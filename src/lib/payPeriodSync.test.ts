import { describe, expect, it } from 'vitest'
import { emptyPeriodIds, planPayPeriodSync, planRealign, type StoredPeriodLike } from './payPeriodSync'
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
    expect(plan).toEqual({ inserts: [], finalize: [], updateSnapshot: [], relocate: [] })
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
  it('country or currency changed: closed and past periods move to the new country and currency', () => {
    const se = { work_country: 'SE', tax_residence: 'SE', contract_type: 'employment', tax_params: { table: 33 } }
    const stored: StoredPeriodLike[] = [
      { id: 'closed', period_start: '2026-10-10', period_end: '2026-11-09', hourly_rate_snapshot: 2600, tax_percentage_snapshot: 0, currency: 'SEK', is_finalized: true, payment_date: '2026-11-25', ...se },
      { id: 'past', period_start: '2026-11-10', period_end: '2026-12-09', hourly_rate_snapshot: 2600, tax_percentage_snapshot: 0, currency: 'SEK', is_finalized: false, payment_date: '2026-12-25', ...se },
      { id: 'same', period_start: '2026-09-10', period_end: '2026-10-09', hourly_rate_snapshot: 30, tax_percentage_snapshot: 0, currency: 'PLN', is_finalized: true, payment_date: '2026-10-25', ...tax },
    ]
    const plan = planPayPeriodSync([], '2026-12-15', { hourlyRate: 2600, taxPercentage: 0, currency: 'PLN', rule, tax }, stored)
    expect(plan.relocate.map((r) => [r.id, r.was_finalized, r.currency, r.work_country, r.contract_type])).toEqual([
      ['closed', true, 'PLN', 'PL', 'employment'],
      ['past', false, 'PLN', 'PL', 'employment'],
    ])
    expect(plan.finalize).toEqual(['past'])
  })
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

describe('planRealign: all periods follow a changed period rule', () => {
  const rule = { startDay: 10, paymentDay: 25 }
  const cur = { rule, hourlyRate: 2600, taxPercentage: 0, currency: 'SEK' }
  const base = {
    paid_amount: 0, black_hours: 0, report_text: null, pay_basis: 'hourly' as const,
    hourly_rate_snapshot: 2600, tax_percentage_snapshot: 0, currency: 'SEK', is_finalized: true,
  }
  // the real case: old 1st-to-last periods, both with payments, entries 4–8 Nov
  const nov = { ...base, id: 'nov', period_start: '2026-11-01', period_end: '2026-11-30', payment_date: '2026-12-15', paid_amount: 104832 }
  const dec = { ...base, id: 'dec', period_start: '2026-12-01', period_end: '2026-12-09', payment_date: '2026-12-25', paid_amount: 12 }
  const entries = ['2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08'].map((d) => ({ work_date: d, hours: 12 }))

  it('nothing to do when every period matches the rule', () => {
    const ok = { ...base, id: 'ok', period_start: '2026-11-10', period_end: '2026-12-09', payment_date: '2026-12-25' }
    expect(planRealign([ok], entries, '2026-12-05', cur)).toBeNull()
    expect(planRealign([ok], [], '2026-12-05', { ...cur, rule: { startDay: 10, paymentDay: 20 } })).not.toBeNull()
  })

  it('rebuilds closed periods with payments; payments follow the worked hours', () => {
    const out = planRealign([nov, dec], entries, '2026-12-05', cur)!
    expect(out.map((p) => [p.period_start, p.period_end, p.payment_date, p.is_finalized, p.source_ids])).toEqual([
      ['2026-10-10', '2026-11-09', '2026-11-25', true, ['nov']],
      ['2026-11-10', '2026-12-09', '2026-12-25', false, ['dec']],
    ])
  })

  it('closed periods keep the old snapshot, open ones follow the settings', () => {
    const old = { ...nov, hourly_rate_snapshot: 2000, paid_amount: 0 }
    const out = planRealign([old], entries, '2026-12-05', { ...cur, hourlyRate: 3000 })!
    expect(out[0].hourly_rate_snapshot).toBe(2000)
    expect(out[1].hourly_rate_snapshot).toBe(3000)
  })

  it('black hours move with their period, an edited report survives only an unchanged range', () => {
    const a = { ...base, id: 'a', period_start: '2026-11-10', period_end: '2026-12-09', payment_date: '2026-12-20', black_hours: 5, report_text: 'mine' }
    const out = planRealign([a], [], '2026-12-05', cur)!
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ black_hours: 5, report_text: 'mine', payment_date: '2026-12-25', source_ids: ['a'] })
    const moved = planRealign([{ ...dec, black_hours: 3, report_text: 'x' }], [], '2026-12-05', cur)!
    expect(moved[0]).toMatchObject({ period_start: '2026-11-10', black_hours: 3, report_text: null })
  })

  it('empty old periods disappear, every period with payments is mapped once', () => {
    const empty = { ...base, id: 'e', period_start: '2026-08-01', period_end: '2026-08-31', payment_date: '2026-09-15' }
    const out = planRealign([empty, nov, dec], entries, '2026-12-05', cur)!
    const ids = out.flatMap((p) => p.source_ids)
    expect(ids.filter((i) => i === 'nov' || i === 'dec').sort()).toEqual(['dec', 'nov'])
    expect(out.every((p) => p.period_start >= '2026-10-10')).toBe(true)
  })
})
