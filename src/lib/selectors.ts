import { resolvePeriod, paymentDateFor, type PeriodRule } from './periods'
import { toScaled } from './money'
import type { PayPeriod } from '../types/db'
import type { ISODate } from './dates'

export interface CurrentPeriodInfo {
  start: ISODate
  end: ISODate
  paymentDate: ISODate
  stored: PayPeriod | null
}

export function currentPeriod(today: ISODate, rule: PeriodRule, periods: PayPeriod[]): CurrentPeriodInfo {
  const stored = periods.find((p) => p.period_start <= today && today <= p.period_end) ?? null
  if (stored) {
    return { start: stored.period_start, end: stored.period_end, paymentDate: stored.payment_date ?? paymentDateFor({ start: stored.period_start, end: stored.period_end }, rule.paymentDay), stored }
  }
  const r = resolvePeriod(today, rule, periods.map((p) => ({ start: p.period_start, end: p.period_end })))
  return { ...r, paymentDate: paymentDateFor(r, rule.paymentDay), stored: null }
}

/** The pay period whose payment is due next (or overdue), ignoring fully paid / zero ones. */
export function nextPayment(today: ISODate, periods: PayPeriod[]): { period: PayPeriod; overdue: boolean } | null {
  const open = periods
    .filter((p) => p.status !== 'paid' && payoutCents(p) > 0 && p.payment_date)
    .sort((a, b) => (a.payment_date! < b.payment_date! ? -1 : 1))
  if (!open.length) return null
  const p = open[0]
  return { period: p, overdue: p.payment_date! < today }
}

/** What is actually paid for the period: official net + black hours incl. their holiday pay. */
export function payoutCents(p: Pick<PayPeriod, 'net_salary' | 'actual_total'>): number {
  return p.actual_total === undefined || p.actual_total === null ? toScaled(p.net_salary) : toScaled(p.actual_total)
}

export function remainingCents(p: Pick<PayPeriod, 'net_salary' | 'paid_amount' | 'actual_total'>): number {
  return Math.max(0, payoutCents(p) - toScaled(p.paid_amount))
}
