import { toScaled } from './money'
import { planTaxUpdates } from './taxSync'
import type { PayPeriod } from '../types/db'

/** Amounts of a period in cents (hours in hundredths), the same formulas as the database trigger. */
export interface PeriodFigures {
  workedH: number
  blackH: number
  officialH: number
  grossCents: number
  taxCents: number
  netCents: number
  holidayCents: number
  blackPayCents: number
  /** Sweden: 30 % of the black gross, taken before the holiday pay */
  blackTaxCents: number
  blackNetCents: number
  blackHolidayCents: number
  blackTotalCents: number
  payoutCents: number
  /** more black hours than hours worked: the official salary is 0 */
  overWorked: boolean
}

const roundDiv = (a: number, b: number) => Math.round(a / b)

/** Value of all worked hours (before black hours are taken out). */
export function workedGrossCents(p: PayPeriod): number {
  if (p.worked_gross !== undefined && p.worked_gross !== null && (toScaled(p.worked_gross) > 0 || toScaled(p.total_hours) === 0)) {
    return toScaled(p.worked_gross)
  }
  // rows written before worked_gross existed: official gross + black pay
  return toScaled(p.gross_salary) + ((p.pay_basis ?? 'hourly') === 'monthly' ? 0 : toScaled(p.black_pay ?? 0))
}

/**
 * What the period would look like with `blackHours` black hours, without saving:
 * black hours come out of the worked hours, the official salary and its deductions
 * are recomputed (the same tax rule and year-to-date as the saved calculation),
 * black pay: Sweden takes 30 % tax first and adds 13 % holiday pay on what is left
 * (gross × 0.70 × 1.13); other countries pay it untaxed without holiday pay.
 */
export function previewBlackHours(period: PayPeriod, periods: PayPeriod[], blackHours: number): PeriodFigures {
  const monthly = (period.pay_basis ?? 'hourly') === 'monthly'
  const rateCents = toScaled(period.hourly_rate_snapshot)
  const workedH = toScaled(period.total_hours)
  const blackH = Math.round(blackHours * 100)
  const blackPayCents = roundDiv(blackH * rateCents, 100)
  const grossCents = monthly ? toScaled(period.monthly_salary_snapshot ?? 0) : Math.max(workedGrossCents(period) - blackPayCents, 0)
  const officialH = monthly ? workedH : Math.max(workedH - blackH, 0)

  let taxCents = roundDiv(grossCents * toScaled(period.tax_percentage_snapshot), 10_000)
  if (period.contract_type && period.contract_type !== 'manual') {
    const gross = grossCents / 100
    const changed = periods.map((p) => (p.id === period.id ? { ...p, gross_salary: gross, tax_status: 'stale' as const, tax_breakdown: null } : p))
    const patch = planTaxUpdates(changed, new Date().toISOString()).find((x) => x.id === period.id)
    if (patch && patch.patch.deductions_total !== null && patch.patch.deductions_total !== undefined) {
      taxCents = toScaled(patch.patch.deductions_total)
    }
  }
  const rate = toScaled(period.holiday_rate ?? 0) // 13.00 -> 1300
  const holidayCents = roundDiv(grossCents * rate, 10_000)
  const blackTaxRate = period.work_country === 'SE' ? 3000 : 0 // 30.00 %
  const blackTaxCents = roundDiv(blackPayCents * blackTaxRate, 10_000)
  const blackNetCents = blackPayCents - blackTaxCents
  const blackHolidayCents = roundDiv(blackNetCents * rate, 10_000)
  const blackTotalCents = blackNetCents + blackHolidayCents
  const netCents = grossCents - taxCents
  return {
    workedH,
    blackH,
    officialH,
    grossCents,
    taxCents,
    netCents,
    holidayCents,
    blackPayCents,
    blackTaxCents,
    blackNetCents,
    blackHolidayCents,
    blackTotalCents,
    payoutCents: netCents + blackTotalCents + toScaled(period.sick_pay ?? 0),
    overWorked: !monthly && blackH > workedH,
  }
}
