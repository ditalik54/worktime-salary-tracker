import { describe, expect, it } from 'vitest'
import { addDays, daysInMonth, isLeapYear, isValidISODate, todayISO } from './dates'
import { buildTimeline, listPeriods, paymentDateFor, periodForDate, resolvePeriod, DEFAULT_RULE } from './periods'

describe('dates', () => {
  it('knows leap years', () => {
    expect(isLeapYear(2024)).toBe(true)
    expect(isLeapYear(2027)).toBe(false)
    expect(isLeapYear(2028)).toBe(true)
    expect(isLeapYear(1900)).toBe(false)
    expect(isLeapYear(2000)).toBe(true)
  })
  it('knows month lengths', () => {
    expect(daysInMonth(2027, 2)).toBe(28)
    expect(daysInMonth(2028, 2)).toBe(29)
    expect(daysInMonth(2027, 4)).toBe(30)
    expect(daysInMonth(2027, 12)).toBe(31)
  })
  it('adds days across months and years', () => {
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01')
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
    expect(addDays('2027-12-31', 1)).toBe('2028-01-01')
    expect(addDays('2028-01-01', -1)).toBe('2027-12-31')
    // across the EU DST switch (last Sunday of March / October)
    expect(addDays('2027-03-27', 2)).toBe('2027-03-29')
    expect(addDays('2027-10-30', 2)).toBe('2027-11-01')
  })
  it('validates ISO dates', () => {
    expect(isValidISODate('2027-02-29')).toBe(false)
    expect(isValidISODate('2028-02-29')).toBe(true)
    expect(isValidISODate('2027-13-01')).toBe(false)
  })
  it('todayISO respects a time zone', () => {
    // 23:30 UTC on Jan 9 is already Jan 10 in Warsaw (UTC+1)
    const instant = new Date('2027-01-09T23:30:00Z')
    expect(todayISO(instant, 'Europe/Warsaw')).toBe('2027-01-10')
    expect(todayISO(instant, 'UTC')).toBe('2027-01-09')
  })
})

describe('periodForDate (default 10th → 9th)', () => {
  it('the 10th belongs to the new period', () => {
    expect(periodForDate('2027-01-10')).toEqual({ start: '2027-01-10', end: '2027-02-09' })
    expect(periodForDate('2027-02-10')).toEqual({ start: '2027-02-10', end: '2027-03-09' })
  })
  it('the 9th belongs to the previous period', () => {
    expect(periodForDate('2027-02-09')).toEqual({ start: '2027-01-10', end: '2027-02-09' })
  })
  it('handles February in a normal year', () => {
    expect(periodForDate('2027-02-28')).toEqual({ start: '2027-02-10', end: '2027-03-09' })
    expect(periodForDate('2027-03-01')).toEqual({ start: '2027-02-10', end: '2027-03-09' })
  })
  it('handles February in a leap year', () => {
    expect(periodForDate('2028-02-29')).toEqual({ start: '2028-02-10', end: '2028-03-09' })
  })
  it('handles the year transition', () => {
    expect(periodForDate('2027-12-31')).toEqual({ start: '2027-12-10', end: '2028-01-09' })
    expect(periodForDate('2028-01-01')).toEqual({ start: '2027-12-10', end: '2028-01-09' })
    expect(periodForDate('2028-01-09')).toEqual({ start: '2027-12-10', end: '2028-01-09' })
    expect(periodForDate('2028-01-10')).toEqual({ start: '2028-01-10', end: '2028-02-09' })
    expect(periodForDate('2027-01-05')).toEqual({ start: '2026-12-10', end: '2027-01-09' })
  })
  it('handles different month lengths with start day 1', () => {
    const r = { startDay: 1, paymentDay: 10 }
    expect(periodForDate('2027-04-30', r)).toEqual({ start: '2027-04-01', end: '2027-04-30' })
    expect(periodForDate('2027-02-15', r)).toEqual({ start: '2027-02-01', end: '2027-02-28' })
    expect(periodForDate('2028-02-29', r)).toEqual({ start: '2028-02-01', end: '2028-02-29' })
    expect(periodForDate('2027-01-31', r)).toEqual({ start: '2027-01-01', end: '2027-01-31' })
  })
  it('start day 28 works through February', () => {
    const r = { startDay: 28, paymentDay: 10 }
    expect(periodForDate('2027-02-27', r)).toEqual({ start: '2027-01-28', end: '2027-02-27' })
    expect(periodForDate('2027-02-28', r)).toEqual({ start: '2027-02-28', end: '2027-03-27' })
  })
  it('consecutive periods never overlap and leave no gaps over 3 years', () => {
    const list = listPeriods('2027-01-01', '2029-12-31', DEFAULT_RULE)
    for (let i = 1; i < list.length; i++) {
      expect(list[i].start).toBe(addDays(list[i - 1].end, 1))
      expect(list[i].start.slice(8)).toBe('10')
    }
    // every day maps to exactly one period
    let d = '2027-01-01'
    while (d <= '2029-12-31') {
      expect(list.filter((p) => p.start <= d && d <= p.end)).toHaveLength(1)
      d = addDays(d, 1)
    }
  })
})

describe('paymentDateFor', () => {
  it('default: period Jan 10 – Feb 9 is paid Feb 25', () => {
    expect(paymentDateFor({ start: '2027-01-10', end: '2027-02-09' }, 25)).toBe('2027-02-25')
  })
  it('year transition: Dec 10 – Jan 9 paid Jan 25 next year', () => {
    expect(paymentDateFor({ start: '2027-12-10', end: '2028-01-09' }, 25)).toBe('2028-01-25')
  })
  it('payment day before period end moves to next month', () => {
    expect(paymentDateFor({ start: '2027-01-01', end: '2027-01-31' }, 10)).toBe('2027-02-10')
  })
  it('payment day 31 is clamped to the month length', () => {
    expect(paymentDateFor({ start: '2027-01-10', end: '2027-02-09' }, 31)).toBe('2027-02-28')
    expect(paymentDateFor({ start: '2028-01-10', end: '2028-02-09' }, 31)).toBe('2028-02-29')
  })
})

describe('buildTimeline with stored periods', () => {
  it('keeps stored periods and clips rule periods after a start-day change', () => {
    const stored = [{ start: '2027-01-10', end: '2027-02-09' }]
    const t = buildTimeline('2027-01-15', '2027-04-15', { startDay: 1, paymentDay: 10 }, stored)
    expect(t.map(({ start, end }) => [start, end])).toEqual([
      ['2027-01-10', '2027-02-09'],
      ['2027-02-10', '2027-02-28'],
      ['2027-03-01', '2027-03-31'],
      ['2027-04-01', '2027-04-30'],
    ])
    expect(t[0].stored).toBe(true)
  })
  it('clips a rule period ending inside a later stored one', () => {
    const stored = [{ start: '2027-03-01', end: '2027-03-31' }]
    expect(resolvePeriod('2027-02-20', DEFAULT_RULE, stored)).toEqual({ start: '2027-02-10', end: '2027-02-28' })
    expect(resolvePeriod('2027-03-05', DEFAULT_RULE, stored)).toEqual({ start: '2027-03-01', end: '2027-03-31' })
    expect(resolvePeriod('2027-04-01', DEFAULT_RULE, stored)).toEqual({ start: '2027-04-01', end: '2027-04-09' })
  })
})
