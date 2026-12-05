import { describe, expect, it } from 'vitest'
import { previewBlackHours } from './blackPreview'
import type { PayPeriod } from '../types/db'

const se = {
  id: 'p', period_start: '2027-03-10', period_end: '2027-04-09', payment_date: '2027-04-25',
  hourly_rate_snapshot: 200, tax_percentage_snapshot: 20, currency: 'SEK', total_hours: 10,
  gross_salary: 2000, worked_gross: 2000, tax_amount: 400, net_salary: 1600, black_hours: 0, black_pay: 0,
  holiday_rate: 13, contract_type: 'manual', pay_basis: 'hourly', work_country: 'SE',
} as unknown as PayPeriod

describe('previewBlackHours', () => {
  it('takes black hours out of the worked hours (same numbers as the database trigger)', () => {
    const f = previewBlackHours(se, [se], 5)
    expect(f).toMatchObject({
      workedH: 1000, blackH: 500, officialH: 500, grossCents: 100000, taxCents: 20000, netCents: 80000,
      holidayCents: 13000, blackPayCents: 100000, blackTaxCents: 30000, blackNetCents: 70000, blackHolidayCents: 9100, blackTotalCents: 79100, payoutCents: 159100, overWorked: false,
    })
  })
  it('Sweden, the specification example: 225 x 60 -> 13 500, -30 % -> 9 450, +13 % -> 10 678.50', () => {
    const p = { ...se, hourly_rate_snapshot: 225, total_hours: 60, worked_gross: 13500, gross_salary: 0 } as unknown as PayPeriod
    expect(previewBlackHours(p, [p], 60)).toMatchObject({ blackPayCents: 1350000, blackTaxCents: 405000, blackNetCents: 945000, blackHolidayCents: 122850, blackTotalCents: 1067850 })
  })
  it('other countries: no 30 % and no 13 % on black hours', () => {
    const pl = { ...se, work_country: 'PL', holiday_rate: 0 } as unknown as PayPeriod
    expect(previewBlackHours(pl, [pl], 5)).toMatchObject({ blackPayCents: 100000, blackTaxCents: 0, blackHolidayCents: 0, blackTotalCents: 100000 })
  })
  it('0 black hours = the saved official salary', () => {
    expect(previewBlackHours(se, [se], 0)).toMatchObject({ grossCents: 200000, netCents: 160000, payoutCents: 160000 })
  })
  it('more black hours than worked: official salary is 0 and it is flagged', () => {
    expect(previewBlackHours(se, [se], 12)).toMatchObject({ officialH: 0, grossCents: 0, blackPayCents: 240000, overWorked: true })
  })
  it('rows saved before worked_gross existed: official gross + black pay', () => {
    const old = { ...se, worked_gross: undefined, gross_salary: 2000, black_hours: 5, black_pay: 1000 } as unknown as PayPeriod
    expect(previewBlackHours(old, [old], 5).grossCents).toBe(200000)
  })
  it('Swedish tax table: deductions recomputed with the tax engine', () => {
    const t = { ...se, contract_type: 'employment', tax_residence: 'SE', tax_params: { seTable: 32 }, tax_percentage_snapshot: 0, total_hours: 150, worked_gross: 30000, gross_salary: 30000, hourly_rate_snapshot: 200, payment_date: '2026-12-25', period_end: '2026-12-09', period_start: '2026-11-10' } as unknown as PayPeriod
    const f = previewBlackHours(t, [t], 0)
    expect(f.taxCents).toBe(570300) // Skatteverket table 32, 30 000 kr -> 5 703 kr
    const g = previewBlackHours(t, [t], 50)
    expect(g.grossCents).toBe(2000000)
    expect(g.taxCents).toBeLessThan(570300)
  })
})
