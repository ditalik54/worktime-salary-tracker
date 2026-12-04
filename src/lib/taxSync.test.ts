import { describe, expect, it } from 'vitest'
import { planTaxUpdates } from './taxSync'
import type { PayPeriod } from '../types/db'

const base = (over: Partial<PayPeriod>): PayPeriod => ({
  id: 'p',
  user_id: 'u',
  period_start: '2026-04-10',
  period_end: '2026-05-09',
  payment_date: '2026-05-25',
  hourly_rate_snapshot: 30,
  tax_percentage_snapshot: 0,
  currency: 'PLN',
  total_hours: 160.2,
  gross_salary: 4806,
  tax_amount: 0,
  net_salary: 4806,
  paid_amount: 0,
  status: 'pending',
  is_finalized: false,
  finalized_at: null,
  created_at: '',
  work_country: 'PL',
  tax_residence: 'PL',
  contract_type: 'employment',
  tax_year: null,
  tax_params: { pit2: true },
  tax_rule_version: null,
  tax_status: 'stale',
  deductions_total: null,
  tax_breakdown: null,
  tax_calculated_at: null,
  pay_basis: 'hourly',
  monthly_salary_snapshot: 0,
  ...over,
})

describe('planTaxUpdates', () => {
  it('computes a breakdown for a stale engine period and records history', () => {
    const [u] = planTaxUpdates([base({})], '2026-05-26T10:00:00Z')
    expect(u.patch.tax_status).toBe('full')
    expect(u.patch.deductions_total).toBe(1200.15) // 4806 − 3605.85
    expect(u.patch.tax_rule_version).toBe('PL-UOP-2026.1')
    expect(u.history?.net).toBe(3605.85)
    expect(u.history?.employer_total).toBeGreaterThan(0)
  })

  it('does nothing when the stored breakdown is current', () => {
    const [u] = planTaxUpdates([base({})], 'now')
    const fresh = base({ tax_breakdown: u.patch.tax_breakdown, tax_status: 'full', tax_rule_version: 'PL-UOP-2026.1', deductions_total: 1200.15 })
    expect(planTaxUpdates([fresh], 'now')).toEqual([])
  })

  it('manual periods are never touched', () => {
    expect(planTaxUpdates([base({ contract_type: 'manual' })], 'now')).toEqual([])
  })

  it('unsupported combination: no invented numbers, status unsupported', () => {
    const [u] = planTaxUpdates([base({ work_country: 'DE', tax_residence: 'DE' })], 'now')
    expect(u.patch).toMatchObject({ tax_status: 'unsupported', tax_breakdown: null, deductions_total: null })
  })

  it('finalized periods keep their rule version even if a newer one would apply', () => {
    const p = base({ is_finalized: true, tax_rule_version: 'PL-UOP-2026.1', tax_year: null, payment_date: '2027-01-25', tax_status: 'stale' })
    const [u] = planTaxUpdates([p], 'now')
    expect(u.patch.tax_rule_version).toBeUndefined()
    expect(u.history?.rule_version).toBe('PL-UOP-2026.1')
  })

  it('year-to-date carries the 120 000 zł threshold into later periods', () => {
    const periods = Array.from({ length: 12 }, (_, i) =>
      base({ id: `m${i}`, period_start: `2026-${String(i + 1).padStart(2, '0')}-01`, payment_date: `2026-${String(i + 1).padStart(2, '0')}-25`, gross_salary: 15000 }),
    )
    const ups = planTaxUpdates(periods, 'now')
    const tax = (id: string) => ups.find((u) => u.id === id)!.history!.income_tax
    expect(Number(tax('m11'))).toBeGreaterThan(Number(tax('m0')))
  })
})
