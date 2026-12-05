import { describe, expect, it } from 'vitest'
import { emptyPeriodIds, misalignedPeriodIds, planPayPeriodSync, type StoredPeriodLike } from './payPeriodSync'
import { DEFAULT_RULE } from './periods'

const settings = { hourlyRate: 30, taxPercentage: 12, currency: 'PLN', rule: DEFAULT_RULE }

describe('planPayPeriodSync', () => {
  it('creates the current period and periods that have entries', () => {
    const plan = planPayPeriodSync(['2027-01-12', '2027-01-20', '2026-11-15'], '2027-02-15', settings, [])
    expect(plan.inserts.map((i) => [i.period_start, i.period_end, i.is_finalized, i.payment_date])).toEqual([
      ['2026-11-10', '2026-12-09', true, '2026-12-25'],
      ['2027-01-10', '2027-02-09', true, '2027-02-25'],
      ['2027-02-10', '2027-03-09', false, '2027-03-25'],
    ])
    expect(plan.inserts[0].hourly_rate_snapshot).toBe(30)
  })

  it('finalizes open periods whose end date has passed', () => {
    const stored: StoredPeriodLike[] = [
      { id: 'p1', period_start: '2027-01-10', period_end: '2027-02-09', hourly_rate_snapshot: 30, tax_percentage_snapshot: 12, currency: 'PLN', is_finalized: false, payment_date: '2027-02-25' },
    ]
    const plan = planPayPeriodSync([], '2027-02-10', settings, stored)
    expect(plan.finalize).toEqual(['p1'])
    expect(plan.inserts.map((i) => i.period_start)).toEqual(['2027-02-10'])
  })

  it('historical rate change: finalized periods are never re-snapshotted', () => {
    const stored: StoredPeriodLike[] = [
      { id: 'old', period_start: '2027-01-10', period_end: '2027-02-09', hourly_rate_snapshot: 30, tax_percentage_snapshot: 12, currency: 'PLN', is_finalized: true, payment_date: '2027-02-25' },
      { id: 'cur', period_start: '2027-02-10', period_end: '2027-03-09', hourly_rate_snapshot: 30, tax_percentage_snapshot: 12, currency: 'PLN', is_finalized: false, payment_date: '2027-03-25' },
    ]
    const plan = planPayPeriodSync(['2027-01-15', '2027-02-15'], '2027-02-20', { ...settings, hourlyRate: 35, taxPercentage: 10 }, stored)
    expect(plan.finalize).toEqual([])
    expect(plan.updateSnapshot).toMatchObject([{ id: 'cur', hourly_rate_snapshot: 35, tax_percentage_snapshot: 10, currency: 'PLN' }])
    expect(plan.inserts).toEqual([])
  })

  it('does nothing when everything is in sync', () => {
    const stored: StoredPeriodLike[] = [
      { id: 'cur', period_start: '2027-02-10', period_end: '2027-03-09', hourly_rate_snapshot: '30.00', tax_percentage_snapshot: '12.00', currency: 'PLN', is_finalized: false, payment_date: '2027-03-25' },
    ]
    const plan = planPayPeriodSync(['2027-02-15'], '2027-02-20', settings, stored)
    expect(plan).toEqual({ inserts: [], finalize: [], updateSnapshot: [] })
  })

  it('creates future periods for future-dated entries as open', () => {
    const plan = planPayPeriodSync(['2027-04-12'], '2027-02-20', settings, [])
    expect(plan.inserts.map((i) => [i.period_start, i.is_finalized])).toEqual([
      ['2027-02-10', false],
      ['2027-04-10', false],
    ])
  })
})

describe('planPayPeriodSync — tax snapshot', () => {
  const rule = { startDay: 10, paymentDay: 25 }
  const tax = { work_country: 'PL', tax_residence: 'PL', contract_type: 'employment', tax_year: null, tax_params: { pit2: true }, pay_basis: 'hourly' as const, monthly_salary_snapshot: 0 }
  it('new periods get the tax settings; finalized periods are left alone', () => {
    const stored = [
      { id: 'old', period_start: '2026-04-10', period_end: '2026-05-09', hourly_rate_snapshot: 30, tax_percentage_snapshot: 0, currency: 'PLN', is_finalized: true, payment_date: '2026-05-25', contract_type: 'manual' },
      { id: 'cur', period_start: '2026-05-10', period_end: '2026-06-09', hourly_rate_snapshot: 30, tax_percentage_snapshot: 0, currency: 'PLN', is_finalized: false, payment_date: '2026-06-25', contract_type: 'manual' },
    ]
    const plan = planPayPeriodSync(['2026-05-15', '2026-06-20'], '2026-05-20', { hourlyRate: 30, taxPercentage: 0, currency: 'PLN', rule, tax }, stored)
    expect(plan.updateSnapshot.map((u) => u.id)).toEqual(['cur'])
    expect(plan.updateSnapshot[0]).toMatchObject({ contract_type: 'employment', work_country: 'PL', tax_params: { pit2: true } })
    expect(plan.inserts[0]).toMatchObject({ period_start: '2026-06-10', contract_type: 'employment' })
  })
  it('unchanged tax settings produce no update', () => {
    const stored = [{ id: 'cur', period_start: '2026-05-10', period_end: '2026-06-09', hourly_rate_snapshot: 30, tax_percentage_snapshot: 0, currency: 'PLN', is_finalized: false, payment_date: '2026-06-25', ...tax, tax_params: { pit2: true, under26: false } }]
    const plan = planPayPeriodSync(['2026-05-15'], '2026-05-20', { hourlyRate: 30, taxPercentage: 0, currency: 'PLN', rule, tax }, stored)
    expect(plan.updateSnapshot).toEqual([])
  })
})

describe('empty periods are removed automatically', () => {
  const base = { paid_amount: 0, black_hours: 0, report_text: null, pay_basis: 'hourly' as const }
  const periods = [
    { ...base, id: 'oct', period_start: '2026-10-01', period_end: '2026-10-31' },
    { ...base, id: 'nov', period_start: '2026-11-01', period_end: '2026-11-30' },
    { ...base, id: 'cur', period_start: '2026-12-01', period_end: '2026-12-09' },
    { ...base, id: 'paid', period_start: '2026-08-01', period_end: '2026-08-31', paid_amount: 100 },
    { ...base, id: 'black', period_start: '2026-07-01', period_end: '2026-07-31', black_hours: 5 },
    { ...base, id: 'report', period_start: '2026-06-01', period_end: '2026-06-30', report_text: 'x' },
    { ...base, id: 'salary', period_start: '2026-05-01', period_end: '2026-05-31', pay_basis: 'monthly' as const },
  ]
  it('only periods with no hours, black hours, payments or report, and never the current one', () => {
    expect(emptyPeriodIds(periods, ['2026-11-04'], '2026-12-05')).toEqual(['oct'])
  })
})

describe('periods are rebuilt after the period rule changes', () => {
  const rule = { startDay: 10, paymentDay: 25 }
  const cur = { rule, hourlyRate: 2600, taxPercentage: 0, currency: 'SEK' }
  const base = { paid_amount: 0, black_hours: 0, report_text: null, pay_basis: 'hourly' as const, hourly_rate_snapshot: 2600, tax_percentage_snapshot: 0, currency: 'SEK' }
  const nov = { ...base, id: 'nov', period_start: '2026-11-01', period_end: '2026-11-30', payment_date: '2026-12-15' }
  const dec = { ...base, id: 'dec', period_start: '2026-12-01', period_end: '2026-12-09', payment_date: '2026-12-25' }

  it('old 1st-to-last periods are rebuilt when nothing would be lost', () => {
    expect(misalignedPeriodIds([nov, dec], cur).sort()).toEqual(['dec', 'nov'])
  })
  it('aligned periods are left alone', () => {
    const ok = { ...base, id: 'ok', period_start: '2026-11-10', period_end: '2026-12-09', payment_date: '2026-12-25' }
    expect(misalignedPeriodIds([ok], cur)).toEqual([])
    expect(misalignedPeriodIds([ok], { ...cur, rule: { startDay: 10, paymentDay: 20 } })).toEqual(['ok'])
  })
  it('a period with payments, black hours, a report or another rate is kept, and blocks its neighbour', () => {
    expect(misalignedPeriodIds([{ ...nov, paid_amount: 10 }, dec], cur)).toEqual([])
    expect(misalignedPeriodIds([{ ...nov, black_hours: 2 }], cur)).toEqual([])
    expect(misalignedPeriodIds([{ ...nov, report_text: 'x' }], cur)).toEqual([])
    expect(misalignedPeriodIds([{ ...nov, hourly_rate_snapshot: 2000 }], cur)).toEqual([])
  })
})
