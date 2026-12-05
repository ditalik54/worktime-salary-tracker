import { toScaled } from './money'
import { calculateWithRule, supportFor, type TaxParams } from './tax/engine'
import type { HolidayWithdrawal, PayPeriod } from '../types/db'

/** Countries where holiday pay is calculated (rate set per period by the database). */
export const HOLIDAY_PAY_COUNTRIES = ['SE'] as const
export const holidayApplies = (country: string | null | undefined) => country === 'SE'

export interface HolidayBalance {
  country: string
  currency: string
  /** accumulated holiday pay on the official salary, in minor units */
  totalCents: number
  periods: number
  /** taken out of the fund */
  takenCents: number
  /** what is left: accumulated − taken */
  remainingCents: number
}

/**
 * Accumulated holiday pay per country (and currency). Each pay period counts exactly
 * once, whatever the current settings say, so switching countries never double-counts.
 */
export function holidayBalances(periods: PayPeriod[], withdrawals: Pick<HolidayWithdrawal, 'country' | 'currency' | 'amount'>[] = []): HolidayBalance[] {
  const map = new Map<string, HolidayBalance>()
  for (const p of periods) {
    const amount = toScaled(p.holiday_pay ?? 0)
    if (!amount || !p.work_country) continue
    const key = `${p.work_country}|${p.currency}`
    const b = map.get(key) ?? { country: p.work_country, currency: p.currency, totalCents: 0, periods: 0, takenCents: 0, remainingCents: 0 }
    b.totalCents += amount
    b.periods += 1
    map.set(key, b)
  }
  for (const w of withdrawals) {
    const key = `${w.country}|${w.currency}`
    const b = map.get(key) ?? { country: w.country, currency: w.currency, totalCents: 0, periods: 0, takenCents: 0, remainingCents: 0 }
    b.takenCents += toScaled(w.amount)
    map.set(key, b)
  }
  for (const b of map.values()) b.remainingCents = b.totalCents - b.takenCents
  return [...map.values()].sort((a, b) => a.country.localeCompare(b.country))
}

/** Running balance up to and including a period (for the period summary). */
export function holidayBalanceUntil(periods: PayPeriod[], p: PayPeriod): number {
  return periods
    .filter((x) => x.work_country === p.work_country && x.currency === p.currency && x.period_start <= p.period_start)
    .reduce((s, x) => s + toScaled(x.holiday_pay ?? 0), 0)
}

export interface HolidayContribution {
  /** 'in' = contribution of a pay period, 'out' = money taken from the fund */
  kind: 'in' | 'out'
  /** period id or withdrawal id */
  periodId: string
  start: string
  end: string
  grossCents: number
  /** positive for contributions, negative for withdrawals */
  contributionCents: number
  /** fund balance after this line */
  balanceCents: number
  comment?: string | null
}

/**
 * History of the official holiday pay fund (Sweden): one contribution per pay period
 * (13 % of that period's official gross, dated by the period end) and every withdrawal,
 * oldest first with the running balance. Contributions come from the period rows
 * themselves, so editing hours or salary changes the one row of that period:
 * nothing is ever added twice.
 */
export function holidayHistory(
  periods: PayPeriod[],
  country: string,
  currency: string,
  withdrawals: HolidayWithdrawal[] = [],
): HolidayContribution[] {
  const items: Array<Omit<HolidayContribution, 'balanceCents'> & { at: string }> = [
    ...periods
      .filter((p) => p.work_country === country && p.currency === currency && toScaled(p.holiday_pay ?? 0) !== 0)
      .map((p) => ({ kind: 'in' as const, periodId: p.id, start: p.period_start, end: p.period_end, at: p.period_end, grossCents: toScaled(p.gross_salary), contributionCents: toScaled(p.holiday_pay ?? 0) })),
    ...withdrawals
      .filter((w) => w.country === country && w.currency === currency)
      .map((w) => ({ kind: 'out' as const, periodId: w.id, start: w.taken_on, end: w.taken_on, at: w.taken_on, grossCents: 0, contributionCents: -toScaled(w.amount), comment: w.comment })),
  ].sort((a, b) => (a.at === b.at ? (a.kind === 'in' ? -1 : 1) : a.at < b.at ? -1 : 1))
  let balance = 0
  return items.map(({ at: _at, ...x }) => {
    balance += x.contributionCents
    return { ...x, balanceCents: balance }
  })
}

export interface WithdrawalTax {
  grossCents: number
  taxCents: number
  netCents: number
  /** the pay period whose salary the withdrawal is taxed together with */
  period: Pick<PayPeriod, 'id' | 'period_start' | 'period_end'>
  table: number | null
}

/**
 * Tax on money taken from the Swedish holiday fund. Holiday pay is taxed like salary:
 * it is added to the salary of the pay period it is paid in and the tax table of that
 * period is applied, so the tax is table(salary + earlier withdrawals + this one) minus
 * table(salary + earlier withdrawals). Returns null when there is no Swedish period or
 * no verified rule to use.
 */
export function withdrawalTax(
  periods: PayPeriod[],
  w: { id?: string; country: string; currency: string; taken_on: string; amountCents: number; created_at?: string },
  withdrawals: HolidayWithdrawal[] = [],
): WithdrawalTax | null {
  if (w.country !== 'SE' || w.amountCents <= 0) return null
  const se = periods.filter((p) => p.work_country === 'SE' && p.currency === w.currency).sort((a, b) => (a.period_start < b.period_start ? -1 : 1))
  const period = se.find((p) => p.period_start <= w.taken_on && w.taken_on <= p.period_end) ?? [...se].reverse().find((p) => p.period_start <= w.taken_on) ?? se[0]
  if (!period) return null
  const support = supportFor({
    workCountry: 'SE',
    taxResidence: period.tax_residence ?? 'SE',
    contract: period.contract_type,
    payDate: period.payment_date ?? period.period_end,
    taxYear: period.tax_year,
  })
  if (!support.rule) return null
  // earlier withdrawals paid in the same period are already on top of the salary
  const earlier = withdrawals
    .filter((x) => x.id !== w.id && x.country === w.country && x.currency === w.currency && x.taken_on >= period.period_start && x.taken_on <= period.period_end)
    .filter((x) => (w.id ? x.taken_on < w.taken_on || (x.taken_on === w.taken_on && x.created_at < (w.created_at ?? '')) : true))
    .reduce((s, x) => s + toScaled(x.amount), 0)
  const params = (period.tax_params ?? {}) as TaxParams
  const base = toScaled(period.gross_salary) + earlier
  const before = calculateWithRule(support.rule, base, params).totalDeductionsCents
  const after = calculateWithRule(support.rule, base + w.amountCents, params).totalDeductionsCents
  const taxCents = Math.max(after - before, 0)
  const table = Number((params as { seTable?: unknown }).seTable) || null
  return { grossCents: w.amountCents, taxCents, netCents: w.amountCents - taxCents, period, table }
}
