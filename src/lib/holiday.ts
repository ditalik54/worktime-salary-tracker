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
