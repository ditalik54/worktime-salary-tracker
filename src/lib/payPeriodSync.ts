import { maxISO, minISO, type ISODate } from './dates'
import { buildTimeline, paymentDateFor, periodForDate, type PeriodRule } from './periods'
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
  const plan: SyncPlan = { inserts: [], finalize: [], updateSnapshot: [] }
  const rate = toScaled(settings.hourlyRate) / 100
  const tax = toScaled(settings.taxPercentage) / 100
  const snap = settings.tax ?? MANUAL_SNAPSHOT

  for (const s of stored) {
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
  return plan.inserts.length === 0 && plan.finalize.length === 0 && plan.updateSnapshot.length === 0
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

/**
 * Periods that no longer match the period rule (start day / payment day changed,
 * possibly by mistake and back again). They are rebuilt automatically when nothing
 * would be lost: no payments, no black hours, no edited report, and the same rate,
 * deduction %, currency and pay basis as the current settings (so a closed period's
 * history keeps its own numbers). Anything else stays as it is.
 */
export function misalignedPeriodIds(
  periods: Array<
    Pick<
      PayPeriod,
      'id' | 'period_start' | 'period_end' | 'payment_date' | 'paid_amount' | 'black_hours' | 'report_text' | 'pay_basis' | 'hourly_rate_snapshot' | 'tax_percentage_snapshot' | 'currency'
    >
  >,
  settings: Pick<CurrentSettings, 'rule' | 'hourlyRate' | 'taxPercentage' | 'currency'> & { payBasis?: PayBasis },
): string[] {
  const candidates = periods.filter((p) => {
    const r = periodForDate(p.period_start, settings.rule)
    const aligned = r.start === p.period_start && r.end === p.period_end && p.payment_date === paymentDateFor(r, settings.rule.paymentDay)
    if (aligned) return false
    return (
        toScaled(p.paid_amount) === 0 &&
        toScaled(p.black_hours ?? 0) === 0 &&
        !p.report_text &&
        toScaled(p.hourly_rate_snapshot) === toScaled(settings.hourlyRate) &&
        toScaled(p.tax_percentage_snapshot) === toScaled(settings.taxPercentage) &&
        p.currency === settings.currency &&
        (p.pay_basis ?? 'hourly') === (settings.payBasis ?? 'hourly')
    )
  })
  // A period that has to stay (payments, black hours, …) blocks rebuilding its neighbours:
  // otherwise the gap next to it would be recreated in the same shape on every load.
  const ids = new Set(candidates.map((p) => p.id))
  const kept = periods.filter((p) => !ids.has(p.id))
  const overlapsKept = (r: { start: string; end: string }) => kept.some((k) => k.period_start <= r.end && r.start <= k.period_end)
  return candidates
    .filter((p) => !overlapsKept(periodForDate(p.period_start, settings.rule)) && !overlapsKept(periodForDate(p.period_end, settings.rule)))
    .map((p) => p.id)
}
