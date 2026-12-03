import { maxISO, minISO, type ISODate } from './dates'
import { buildTimeline, paymentDateFor, type PeriodRule } from './periods'
import { toScaled } from './money'
import type { Numeric } from '../types/db'

export interface StoredPeriodLike {
  id: string
  period_start: ISODate
  period_end: ISODate
  hourly_rate_snapshot: Numeric
  tax_percentage_snapshot: Numeric
  currency: string
  is_finalized: boolean
  payment_date: ISODate | null
}

export interface CurrentSettings {
  hourlyRate: Numeric
  taxPercentage: Numeric
  currency: string
  rule: PeriodRule
}

export interface SyncPlan {
  inserts: Array<{
    period_start: ISODate
    period_end: ISODate
    payment_date: ISODate
    hourly_rate_snapshot: number
    tax_percentage_snapshot: number
    currency: string
    is_finalized: boolean
  }>
  /** open periods whose end date has passed -> freeze the snapshot */
  finalize: string[]
  /** open (current/future) periods whose snapshot should follow the current settings */
  updateSnapshot: Array<{ id: string; hourly_rate_snapshot: number; tax_percentage_snapshot: number; currency: string }>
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

  for (const s of stored) {
    if (s.is_finalized) continue
    if (s.period_end < today) {
      plan.finalize.push(s.id)
    } else if (
      toScaled(s.hourly_rate_snapshot) !== toScaled(rate) ||
      toScaled(s.tax_percentage_snapshot) !== toScaled(tax) ||
      s.currency !== settings.currency
    ) {
      plan.updateSnapshot.push({
        id: s.id,
        hourly_rate_snapshot: rate,
        tax_percentage_snapshot: tax,
        currency: settings.currency,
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
    })
  }
  return plan
}

export function isPlanEmpty(plan: SyncPlan): boolean {
  return plan.inserts.length === 0 && plan.finalize.length === 0 && plan.updateSnapshot.length === 0
}
