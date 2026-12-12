import { describe, expect, it } from 'vitest'
import { groupSickDays, sickDates } from './sick'
import type { SickDay } from '../types/db'

const row = (sick_date: string, amount = 200, comment: string | null = null): SickDay => ({ id: sick_date, user_id: 'u', sick_date, amount, comment, created_at: '', updated_at: '' })

describe('sickDates', () => {
  it('lists every calendar day', () => {
    expect(sickDates('2026-12-10', '2026-12-14')).toEqual(['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14'])
  })
  it('skips Saturday and Sunday when asked', () => {
    expect(sickDates('2026-12-10', '2026-12-14', true)).toEqual(['2026-12-10', '2026-12-11', '2026-12-14'])
  })
  it('rejects a reversed or invalid range', () => {
    expect(sickDates('2026-12-14', '2026-12-10')).toEqual([])
    expect(sickDates('bad', '2026-12-10')).toEqual([])
  })
})

describe('groupSickDays', () => {
  it('joins neighbouring days with the same amount, newest range first', () => {
    const g = groupSickDays([row('2026-12-01'), row('2026-12-02'), row('2026-12-03'), row('2026-12-08', 150)])
    expect(g).toHaveLength(2)
    expect(g[1]).toMatchObject({ from: '2026-12-01', to: '2026-12-03', days: 3, perDayCents: 20000, totalCents: 60000 })
    expect(g[0]).toMatchObject({ from: '2026-12-08', days: 1, perDayCents: 15000 })
  })
  it('keeps a working-days-only range together over the weekend', () => {
    const g = groupSickDays([row('2026-12-11'), row('2026-12-14')])
    expect(g).toHaveLength(1)
    expect(g[0]).toMatchObject({ from: '2026-12-11', to: '2026-12-14', days: 2 })
  })
  it('splits on a different amount', () => {
    expect(groupSickDays([row('2026-12-01', 100), row('2026-12-02', 120)])).toHaveLength(2)
  })
})
