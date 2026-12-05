import { diffDays, maxISO, minISO, type ISODate } from './dates'
import { buildTimeline, listPeriods, paymentDateFor, periodForDate, type PeriodRule } from './periods'
import { toScaled } from './money'
import type { Numeric, PayBasis, PayPeriod, TaxParamsJson } from '../types/db'

/** Tax settings copied onto each open pay period (frozen once the period is finalized). */
export interface TaxSnapshot {
  work_country: string | null
  tax_residence: string | null
  contract_type: string
  tax_year: number | null
  tax_params: TaxParamsJson
  pay_basis: PayBasis
  monthly_salary_snapshot: number
}

export interface StoredPeriodLike extends Partial<Omit<TaxSnapshot, 'monthly_salary_snapshot'>> {
  id: string
  period_start: ISODate
  period_end: ISODate
  hourly_rate_snapshot: Numeric
  tax_percentage_snapshot: Numeric
  currency: string
  is_finalized: boolean
  payment_date: ISODate | null
  monthly_salary_snapshot?: Numeric
}

export interface CurrentSettings {
  hourlyRate: Numeric
  taxPercentage: Numeric
  currency: string
  rule: PeriodRule
  /** omitted = manual mode, exactly as before the tax engine existed */
  tax?: TaxSnapshot
}

const MANUAL_SNAPSHOT: TaxSnapshot = {
  work_country: null,
  tax_residence: null,
  contract_type: 'manual',
  tax_year: null,
  tax_params: {},
  pay_basis: 'hourly',
  monthly_salary_snapshot: 0,
}

function canonical(params: TaxParamsJson | undefined): string {
  const p = params ?? {}
  return JSON.stringify(Object.keys(p).filter((k) => p[k]).sort().map((k) => [k, p[k]]))
}

function taxSnapshotDiffers(s: StoredPeriodLike, t: TaxSnapshot): boolean {
  return (
    (s.contract_type ?? 'manual') !== t.contract_type ||
    (s.work_country ?? null) !== t.work_country ||
    (s.tax_residence ?? null) !== t.tax_residence ||
    (s.tax_year ?? null) !== t.tax_year ||
    canonical(s.tax_params) !== canonical(t.tax_params) ||
    (s.pay_basis ?? 'hourly') !== t.pay_basis ||
    toScaled(s.monthly_salary_snapshot ?? 0) !== toScaled(t.monthly_salary_snapshot)
  )
}

export interface SyncPlan {
  inserts: Array<
    {
      period_start: ISODate
      period_end: ISODate
      payment_date: ISODate
      hourly_rate_snapshot: number
      tax_percentage_snapshot: number
      currency: string
      is_finalized: boolean
    } & TaxSnapshot
  >
  /** open periods whose end date has passed -> freeze the snapshot */
  finalize: string[]
  /** open (current/future) periods whose snapshot should follow the current settings */
  updateSnapshot: Array<{ id: string; hourly_rate_snapshot: number; tax_percentage_snapshot: number; currency: string } & TaxSnapshot>
  /**
   * closed or past periods whose country or currency differs from the settings: they move to
   * the new country and currency (amounts are not converted, the rate keeps its number) and
   * their taxes are recalculated under the new country's rules
   */
  relocate: Array<{ id: string; was_finalized: boolean; currency: string } & Pick<TaxSnapshot, 'work_country' | 'tax_residence' | 'contract_type' | 'tax_year' | 'tax_params'>>
}

/**
 * Decide which pay_periods rows to create or update.
 *
 * - A row is created for every period that has work entries, plus the current period.
 * - New rows for periods already over are created finalized with the current settings
 *   (best available value; the user can adjust a finalized snapshot explicitly).
 * - Open rows whose end date has passed are finalized: from then on settings
 *   changes no longer affect them.
 * - Open rows for the current or future periods follow the current settings.
 */
export function planPayPeriodSync(
  entryDates: ISODate[],
  today: ISODate,
  settings: CurrentSettings,
  stored: StoredPeriodLike[],
): SyncPlan {
  const plan: SyncPlan = { inserts: [], finalize: [], updateSnapshot: [], relocate: [] }
  const rate = toScaled(settings.hourlyRate) / 100
  const tax = toScaled(settings.taxPercentage) / 100
  const snap = settings.tax ?? MANUAL_SNAPSHOT

  for (const s of stored) {
    const closed = s.is_finalized || s.period_end < today
    if (closed && settings.tax && ((s.work_country && s.work_country !== snap.work_country) || s.currency !== settings.currency)) {
      plan.relocate.push({
        id: s.id,
        was_finalized: s.is_finalized,
        currency: settings.currency,
        work_country: snap.work_country,
        tax_residence: snap.tax_residence,
        contract_type: snap.contract_type,
        tax_year: snap.tax_year,
        tax_params: snap.tax_params,
      })
    }
    if (s.is_finalized) continue
    if (s.period_end < today) {
      plan.finalize.push(s.id)
    } else if (
      toScaled(s.hourly_rate_snapshot) !== toScaled(rate) ||
      toScaled(s.tax_percentage_snapshot) !== toScaled(tax) ||
      s.currency !== settings.currency ||
      taxSnapshotDiffers(s, snap)
    ) {
      plan.updateSnapshot.push({
        id: s.id,
        hourly_rate_snapshot: rate,
        tax_percentage_snapshot: tax,
        currency: settings.currency,
        ...snap,
      })
    }
  }

  const dates = new Set(entryDates)
  dates.add(today)
  let from = today
  let to = today
  for (const d of dates) {
    from = minISO(from, d)
    to = maxISO(to, d)
  }
  const ranges = stored.map((s) => ({ start: s.period_start, end: s.period_end }))
  const timeline = buildTimeline(from, to, settings.rule, ranges)
  const sortedDates = [...dates].sort()

  for (const p of timeline) {
    if (p.stored) continue
    const hasDate = sortedDates.some((d) => d >= p.start && d <= p.end)
    if (!hasDate) continue
    plan.inserts.push({
      period_start: p.start,
      period_end: p.end,
      payment_date: paymentDateFor(p, settings.rule.paymentDay),
      hourly_rate_snapshot: rate,
      tax_percentage_snapshot: tax,
      currency: settings.currency,
      is_finalized: p.end < today,
      ...snap,
    })
  }
  return plan
}

export function isPlanEmpty(plan: SyncPlan): boolean {
  return plan.inserts.length === 0 && plan.finalize.length === 0 && plan.updateSnapshot.length === 0 && plan.relocate.length === 0
}

/**
 * Past or future pay periods that hold nothing: no work entries, no black hours,
 * no payments, no edited report. They are removed automatically. The period that
 * contains today and monthly-salary periods (paid without hours) are always kept.
 */
export function emptyPeriodIds(
  periods: Array<Pick<PayPeriod, 'id' | 'period_start' | 'period_end' | 'paid_amount' | 'black_hours' | 'report_text' | 'pay_basis'>>,
  entryDates: ISODate[],
  today: ISODate,
): string[] {
  return periods
    .filter(
      (p) =>
        !(p.period_start <= today && today <= p.period_end) &&
        (p.pay_basis ?? 'hourly') !== 'monthly' &&
        toScaled(p.paid_amount) === 0 &&
        toScaled(p.black_hours ?? 0) === 0 &&
        !p.report_text &&
        !entryDates.some((d) => d >= p.period_start && d <= p.period_end),
    )
    .map((p) => p.id)
}

export interface RealignPeriod {
  period_start: ISODate
  period_end: ISODate
  payment_date: ISODate
  hourly_rate_snapshot: Numeric
  tax_percentage_snapshot: Numeric
  currency: string
  is_finalized: boolean
  work_country: string | null
  tax_residence: string | null
  contract_type: string
  tax_year: number | null
  tax_params: TaxParamsJson
  pay_basis: PayBasis
  monthly_salary_snapshot: Numeric
  tax_rule_version: string | null
  black_hours: number
  report_text: string | null
  /** old periods whose payments (and black hours) move here */
  source_ids: string[]
}

type RealignSource = StoredPeriodLike &
  Pick<PayPeriod, 'paid_amount'> &
  Partial<Pick<PayPeriod, 'black_hours' | 'report_text' | 'tax_rule_version'>>

/** True when the period matches the rule exactly (range and payment date). */
export function isAligned(p: Pick<PayPeriod, 'period_start' | 'period_end' | 'payment_date'>, rule: PeriodRule): boolean {
  const r = periodForDate(p.period_start, rule)
  return r.start === p.period_start && r.end === p.period_end && p.payment_date === paymentDateFor(r, rule.paymentDay)
}

const overlapDays = (a: { start: ISODate; end: ISODate }, b: { start: ISODate; end: ISODate }) => {
  const s = maxISO(a.start, b.start)
  const e = minISO(a.end, b.end)
  return s > e ? 0 : diffDays(e, s) + 1
}

/**
 * When the period rule changed, every stored period that no longer matches it is
 * rebuilt — closed ones and ones with payments too, so all screens follow the new
 * settings. Returns the complete new layout (null when everything is aligned):
 *
 * - new periods: every rule period that has work entries, contains today, or receives
 *   payments / black hours / monthly pay from an old period;
 * - each old period moves to the new period that holds most of its worked hours
 *   (then most shared days, then the later one): its payments and black hours go there;
 * - a closed new period keeps the rate / deductions / tax snapshot of the old period that
 *   covered most of its hours, an open one follows the current settings;
 * - an edited report is kept only when the range did not change (otherwise the
 *   automatic report is generated from the entries again).
 */
export function planRealign(
  periods: RealignSource[],
  entries: Array<{ work_date: ISODate; hours: Numeric }>,
  today: ISODate,
  settings: CurrentSettings,
): RealignPeriod[] | null {
  const rule = settings.rule
  if (periods.every((p) => isAligned(p, rule))) return null

  const hoursIn = (r: { start: ISODate; end: ISODate }) =>
    entries.reduce((a, e) => (e.work_date >= r.start && e.work_date <= r.end ? a + toScaled(e.hours) : a), 0)
  const rangeOf = (p: RealignSource) => ({ start: p.period_start, end: p.period_end })
  const inter = (a: { start: ISODate; end: ISODate }, b: { start: ISODate; end: ISODate }) => ({
    start: maxISO(a.start, b.start),
    end: minISO(a.end, b.end),
  })

  // where every old period goes
  const target = new Map<string, { start: ISODate; end: ISODate }>()
  for (const p of periods) {
    const cands = listPeriods(p.period_start, p.period_end, rule)
    let best = cands[0]
    let bestKey = [-1, -1]
    for (const c of cands) {
      const key = [hoursIn(inter(c, rangeOf(p))), overlapDays(c, rangeOf(p))]
      if (key[0] > bestKey[0] || (key[0] === bestKey[0] && key[1] >= bestKey[1])) {
        best = c
        bestKey = key
      }
    }
    target.set(p.id, best)
  }

  const keep = new Map<ISODate, { start: ISODate; end: ISODate }>()
  const add = (r: { start: ISODate; end: ISODate }) => keep.set(r.start, r)
  for (const e of entries) add(periodForDate(e.work_date, rule))
  add(periodForDate(today, rule))
  for (const p of periods) {
    const holds = toScaled(p.paid_amount) > 0 || toScaled(p.black_hours ?? 0) > 0 || (p.pay_basis ?? 'hourly') === 'monthly'
    if (holds) add(target.get(p.id)!)
  }

  const rate = toScaled(settings.hourlyRate) / 100
  const tax = toScaled(settings.taxPercentage) / 100
  const snap = settings.tax ?? MANUAL_SNAPSHOT

  return [...keep.values()]
    .sort((a, b) => (a.start < b.start ? -1 : 1))
    .map((r) => {
      const sources = periods.filter((p) => {
        const t = target.get(p.id)!
        return t.start === r.start
      })
      // the old period that covered most of this one's hours / days
      let owner: RealignSource | undefined
      let ownerKey = [0, 0]
      for (const p of periods) {
        const d = overlapDays(r, rangeOf(p))
        if (!d) continue
        const key = [hoursIn(inter(r, rangeOf(p))), d]
        if (!owner || key[0] > ownerKey[0] || (key[0] === ownerKey[0] && key[1] > ownerKey[1])) {
          owner = p
          ownerKey = key
        }
      }
      const closed = r.end < today
      const fromOwner = closed && owner
      const black = sources.reduce((a, p) => a + toScaled(p.black_hours ?? 0), 0) / 100
      const sameRange = owner && owner.period_start === r.start && owner.period_end === r.end
      return {
        period_start: r.start,
        period_end: r.end,
        payment_date: paymentDateFor(r, rule.paymentDay),
        hourly_rate_snapshot: fromOwner ? owner!.hourly_rate_snapshot : rate,
        tax_percentage_snapshot: fromOwner ? owner!.tax_percentage_snapshot : tax,
        currency: fromOwner ? owner!.currency : settings.currency,
        is_finalized: closed,
        work_country: fromOwner ? (owner!.work_country ?? null) : snap.work_country,
        tax_residence: fromOwner ? (owner!.tax_residence ?? null) : snap.tax_residence,
        contract_type: fromOwner ? (owner!.contract_type ?? 'manual') : snap.contract_type,
        tax_year: fromOwner ? (owner!.tax_year ?? null) : snap.tax_year,
        tax_params: fromOwner ? (owner!.tax_params ?? {}) : snap.tax_params,
        pay_basis: fromOwner ? (owner!.pay_basis ?? 'hourly') : snap.pay_basis,
        monthly_salary_snapshot: fromOwner ? (owner!.monthly_salary_snapshot ?? 0) : snap.monthly_salary_snapshot,
        tax_rule_version: fromOwner ? (owner!.tax_rule_version ?? null) : null,
        black_hours: Math.min(black, 744),
        report_text: sameRange ? (owner!.report_text ?? null) : null,
        source_ids: sources.map((p) => p.id),
      }
    })
}
