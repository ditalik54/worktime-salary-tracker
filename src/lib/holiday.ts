import { toScaled } from './money'
import type { PayPeriod } from '../types/db'

/** Countries where holiday pay is calculated (rate set per period by the database). */
export const HOLIDAY_PAY_COUNTRIES = ['SE'] as const
export const holidayApplies = (country: string | null | undefined) => country === 'SE'

export interface HolidayBalance {
  country: string
  currency: string
  /** accumulated holiday pay on the official salary, in minor units */
  totalCents: number
  periods: number
}

/**
 * Accumulated holiday pay per country (and currency). Each pay period counts exactly
 * once, whatever the current settings say, so switching countries never double-counts.
 */
export function holidayBalances(periods: PayPeriod[]): HolidayBalance[] {
  const map = new Map<string, HolidayBalance>()
  for (const p of periods) {
    const amount = toScaled(p.holiday_pay ?? 0)
    if (!amount || !p.work_country) continue
    const key = `${p.work_country}|${p.currency}`
    const b = map.get(key) ?? { country: p.work_country, currency: p.currency, totalCents: 0, periods: 0 }
    b.totalCents += amount
    b.periods += 1
    map.set(key, b)
  }
  return [...map.values()].sort((a, b) => a.country.localeCompare(b.country))
}

/** Running balance up to and including a period (for the period summary). */
export function holidayBalanceUntil(periods: PayPeriod[], p: PayPeriod): number {
  return periods
    .filter((x) => x.work_country === p.work_country && x.currency === p.currency && x.period_start <= p.period_start)
    .reduce((s, x) => s + toScaled(x.holiday_pay ?? 0), 0)
}

export interface HolidayContribution {
  periodId: string
  start: string
  end: string
  grossCents: number
  contributionCents: number
  /** fund balance after this contribution */
  balanceCents: number
}

/**
 * History of the official holiday pay fund (Sweden): one contribution per pay period,
 * 13 % of that period's official gross, oldest first with the running balance.
 * Contributions come from the period rows themselves, so editing hours or salary
 * changes the one row of that period: nothing is ever added twice.
 */
export function holidayHistory(periods: PayPeriod[], country: string, currency: string): HolidayContribution[] {
  let balance = 0
  return periods
    .filter((p) => p.work_country === country && p.currency === currency && toScaled(p.holiday_pay ?? 0) !== 0)
    .sort((a, b) => (a.period_start < b.period_start ? -1 : 1))
    .map((p) => {
      const c = toScaled(p.holiday_pay ?? 0)
      balance += c
      return { periodId: p.id, start: p.period_start, end: p.period_end, grossCents: toScaled(p.gross_salary), contributionCents: c, balanceCents: balance }
    })
}
