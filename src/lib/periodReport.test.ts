import { describe, expect, it } from 'vitest'
import { generatePeriodReport, periodReport, shortDate } from './periodReport'
import { holidayBalanceUntil, holidayBalances, holidayHistory } from './holiday'
import { payoutCents, remainingCents } from './selectors'
import type { PayPeriod } from '../types/db'

const objects = [
  { id: 'a', name: 'P85380 STC' },
  { id: 'b', name: '7380 Vargen' },
  { id: 'c', name: '7430 Lagmanen' },
  { id: 'd', name: 'Empty' },
]
const period = { period_start: '2026-10-11', period_end: '2026-11-10' }
const entries = [
  { work_object_id: 'a', work_date: '2026-10-11', hours: 8 },
  { work_object_id: 'a', work_date: '2026-10-12', hours: '7.5' },
  { work_object_id: 'b', work_date: '2026-11-10', hours: 6 },
  { work_object_id: 'c', work_date: '2026-10-20', hours: 4 },
  { work_object_id: 'c', work_date: '2026-10-10', hours: 9 }, // previous period
  { work_object_id: 'b', work_date: '2026-11-11', hours: 9 }, // next period
]

describe('period report', () => {
  it('header uses the short period dates', () => {
    expect(shortDate('2026-10-11')).toBe('11.10.26')
  })

  it('one line per location, only this period, and the total', () => {
    const text = generatePeriodReport(period, entries, objects)
    expect(text).toBe(['11.10.26–10.11.26', 'Tim 7380 Vargen — 6', 'Tim 7430 Lagmanen — 4', 'Tim P85380 STC — 15,5', 'Total — 25,5'].join('\n'))
    expect(text).not.toContain('Empty')
  })

  it('an edited report wins over the generated one; null goes back to generated', () => {
    expect(periodReport({ ...period, report_text: 'мій текст' }, entries, objects)).toEqual({ text: 'мій текст', edited: true })
    expect(periodReport({ ...period, report_text: null }, entries, objects).edited).toBe(false)
  })
})

const P = (o: Partial<PayPeriod>): PayPeriod => ({ net_salary: 1000, paid_amount: 0, currency: 'SEK', work_country: 'SE', period_start: '2026-01-01', holiday_pay: 0, ...o }) as PayPeriod

describe('holiday pay balance and payout', () => {
  it('balances are kept per country and each period counts once', () => {
    const list = [
      P({ id: '1', period_start: '2026-01-01', holiday_pay: 260 }),
      P({ id: '2', period_start: '2026-02-01', holiday_pay: '130.50' }),
      P({ id: '3', period_start: '2026-03-01', work_country: 'PL', currency: 'PLN', holiday_pay: 0 }),
    ]
    expect(holidayBalances(list)).toEqual([{ country: 'SE', currency: 'SEK', totalCents: 39050, periods: 2, takenCents: 0, remainingCents: 39050 }])
    expect(holidayBalanceUntil(list, list[0])).toBe(26000)
    expect(holidayBalanceUntil(list, list[1])).toBe(39050)
  })

  it('fund history: one contribution per period (13 % of official gross), running balance, never in the payout', () => {
    const jan = P({ id: 'j', period_start: '2026-01-10', period_end: '2026-02-09', gross_salary: 5000, holiday_pay: 650, net_salary: 4000, actual_total: 4000 })
    const feb = P({ id: 'f', period_start: '2026-02-10', period_end: '2026-03-09', gross_salary: 5000, holiday_pay: 650, net_salary: 4000, actual_total: 4000 })
    const h = holidayHistory([feb, jan], 'SE', 'SEK')
    expect(h.map((x) => [x.periodId, x.contributionCents, x.balanceCents])).toEqual([['j', 65000, 65000], ['f', 65000, 130000]])
    expect(payoutCents(jan)).toBe(400000) // the 650 is not part of the take-home pay
    // an edited period changes its own contribution, nothing is added twice
    const edited = holidayHistory([feb, { ...jan, gross_salary: 6000, holiday_pay: 780 }], 'SE', 'SEK')
    expect(edited.map((x) => x.balanceCents)).toEqual([78000, 143000])
  })

  it('withdrawals reduce what is left, in date order', () => {
    const jan = P({ id: 'j', period_start: '2026-01-10', period_end: '2026-02-09', gross_salary: 5000, holiday_pay: 650 })
    const feb = P({ id: 'f', period_start: '2026-02-10', period_end: '2026-03-09', gross_salary: 5000, holiday_pay: 650 })
    const w = [{ id: 'w', user_id: 'u', country: 'SE', currency: 'SEK', amount: 400, taken_on: '2026-02-20', comment: 'semester', created_at: '' }]
    expect(holidayBalances([jan, feb], w)).toEqual([{ country: 'SE', currency: 'SEK', totalCents: 130000, periods: 2, takenCents: 40000, remainingCents: 90000 }])
    expect(holidayHistory([jan, feb], 'SE', 'SEK', w).map((x) => [x.kind, x.contributionCents, x.balanceCents])).toEqual([
      ['in', 65000, 65000],
      ['out', -40000, 25000],
      ['in', 65000, 90000],
    ])
  })

  it('payout = net + black total; remaining uses it', () => {
    const p = P({ net_salary: 1600, actual_total: 2730, paid_amount: 1600 })
    expect(payoutCents(p)).toBe(273000)
    expect(remainingCents(p)).toBe(113000)
    expect(payoutCents(P({ net_salary: 1600 }))).toBe(160000) // older rows without the column
  })
})
