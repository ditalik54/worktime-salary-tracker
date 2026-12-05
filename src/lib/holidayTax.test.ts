import { describe, expect, it } from 'vitest'
import { withdrawalTax } from './holiday'
import { calculateWithRule, supportFor } from './tax/engine'
import type { HolidayWithdrawal, PayPeriod } from '../types/db'

const period = {
  id: 'p1', period_start: '2026-11-10', period_end: '2026-12-09', payment_date: '2026-12-25',
  work_country: 'SE', tax_residence: 'SE', contract_type: 'employment', tax_year: null,
  tax_params: { seTable: 32 }, currency: 'SEK', gross_salary: '30000.00',
} as unknown as PayPeriod

describe('withdrawalTax (Sweden)', () => {
  it('taxes the withdrawal together with the salary of its period (table 32)', () => {
    const t = withdrawalTax([period], { country: 'SE', currency: 'SEK', taken_on: '2026-12-01', amountCents: 500000 })!
    const rule = supportFor({ workCountry: 'SE', taxResidence: 'SE', contract: 'employment', payDate: '2026-12-25', taxYear: null }).rule!
    const tax = (g: number) => calculateWithRule(rule, g, { seTable: 32 }).totalDeductionsCents
    // table 32, 30 000 kr a month: 5 703 kr (Skatteverket)
    expect(tax(3000000)).toBe(570300)
    expect(t.taxCents).toBe(tax(3500000) - tax(3000000))
    expect(t.taxCents).toBeGreaterThan(0)
    expect(t.netCents).toBe(500000 - t.taxCents)
    expect(t.table).toBe(32)
  })

  it('a second withdrawal in the same period is taxed on top of the first', () => {
    const first = { id: 'w1', country: 'SE', currency: 'SEK', amount: '5000.00', taken_on: '2026-11-20', created_at: '2026-11-20T10:00:00Z' } as HolidayWithdrawal
    const t = withdrawalTax([period], { country: 'SE', currency: 'SEK', taken_on: '2026-12-01', amountCents: 100000 }, [first])!
    const rule = supportFor({ workCountry: 'SE', taxResidence: 'SE', contract: 'employment', payDate: '2026-12-25', taxYear: null }).rule!
    const tax = (g: number) => calculateWithRule(rule, g, { seTable: 32 }).totalDeductionsCents
    expect(t.taxCents).toBe(tax(3600000) - tax(3500000))
  })

  it('no tax outside Sweden', () => {
    expect(withdrawalTax([period], { country: 'PL', currency: 'SEK', taken_on: '2026-12-01', amountCents: 1000 })).toBeNull()
  })
})
