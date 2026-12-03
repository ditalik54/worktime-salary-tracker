import { describe, expect, it } from 'vitest'
import { planPayPeriodSync, type StoredPeriodLike } from './payPeriodSync'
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
    expect(plan.updateSnapshot).toEqual([{ id: 'cur', hourly_rate_snapshot: 35, tax_percentage_snapshot: 10, currency: 'PLN' }])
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
