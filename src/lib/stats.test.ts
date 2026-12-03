import { describe, expect, it } from 'vitest'
import { filterEntries, groupByDay, monthlyStats, objectStats, totalsFor, fillMonths } from './stats'
import type { WorkEntry, WorkObject } from '../types/db'

let n = 0
const entry = (date: string, obj: string, hours: number | string, comment: string | null = null): WorkEntry => ({
  id: `e${++n}`, user_id: 'u', work_object_id: obj, work_date: date, hours, comment,
  created_at: `2027-01-01T00:00:${String(n).padStart(2, '0')}Z`, updated_at: '',
})
const objects: WorkObject[] = [
  { id: 'A', user_id: 'u', name: 'Object A', address: 'Prosta 1', description: null, status: 'active', created_at: '' },
  { id: 'B', user_id: 'u', name: 'Object B', address: null, description: null, status: 'archived', created_at: '' },
]
const src = {
  periods: [{ period_start: '2027-01-10', period_end: '2027-02-09', hourly_rate_snapshot: 30, tax_percentage_snapshot: 12 }],
  hourlyRate: 40,
  taxPercentage: 20,
}

describe('groupByDay', () => {
  it('shows multiple objects per day with a daily total (spec example)', () => {
    const g = groupByDay([entry('2027-01-12', 'A', 8), entry('2027-01-12', 'B', 4), entry('2027-01-13', 'A', 7.5)])
    expect(g[0].date).toBe('2027-01-13')
    expect(g[1].date).toBe('2027-01-12')
    expect(g[1].entries.map((e) => e.work_object_id)).toEqual(['A', 'B'])
    expect(g[1].totalH).toBe(1200)
  })
})

describe('totalsFor', () => {
  it('uses the snapshot of a stored period and current settings elsewhere', () => {
    const t = totalsFor([entry('2027-01-15', 'A', 10), entry('2027-02-15', 'A', 10)], src)
    // 10 × 30 = 300 (tax 36) + 10 × 40 = 400 (tax 80)
    expect(t).toEqual({ hoursH: 2000, grossCents: 70000, taxCents: 11600, netCents: 58400 })
  })
  it('decimal hours', () => {
    expect(totalsFor([entry('2027-01-15', 'A', 7.5), entry('2027-01-16', 'A', 8.25)], src).grossCents).toBe(47250)
  })
})

describe('monthlyStats / objectStats', () => {
  const list = [entry('2027-01-12', 'A', 8), entry('2027-01-12', 'B', 4), entry('2027-03-01', 'A', 6)]
  it('aggregates per calendar month with working-day counts', () => {
    const m = monthlyStats(list, src)
    expect(m.map((x) => [x.month, x.hoursH, x.days])).toEqual([['2027-01', 1200, 1], ['2027-03', 600, 1]])
  })
  it('fills missing months for charts', () => {
    const m = fillMonths(monthlyStats(list, src), (month) => ({ month, hoursH: 0, grossCents: 0, taxCents: 0, netCents: 0, days: 0 }))
    expect(m.map((x) => x.month)).toEqual(['2027-01', '2027-02', '2027-03'])
  })
  it('aggregates per object, archived objects included', () => {
    const s = objectStats(list, objects, src)
    expect(s.map((x) => [x.name, x.hoursH, x.status])).toEqual([['Object A', 1400, 'active'], ['Object B', 400, 'archived']])
  })
})

describe('filterEntries', () => {
  const list = [entry('2027-01-12', 'A', 8, 'Фундамент'), entry('2027-01-20', 'B', 4), entry('2027-02-01', 'A', 6)]
  it('filters by date range', () => {
    expect(filterEntries(list, { from: '2027-01-15', to: '2027-01-31' }, objects)).toHaveLength(1)
  })
  it('filters by object', () => {
    expect(filterEntries(list, { objectId: 'A' }, objects)).toHaveLength(2)
  })
  it('searches comments and object names', () => {
    expect(filterEntries(list, { search: 'фундамент' }, objects)).toHaveLength(1)
    expect(filterEntries(list, { search: 'object b' }, objects)).toHaveLength(1)
    expect(filterEntries(list, { search: 'prosta' }, objects)).toHaveLength(2)
  })
})
