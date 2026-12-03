import { describe, expect, it } from 'vitest'
import { calculateSalary, calculateSalaryFromValues, divRound, scaledToString, toScaled } from './money'

describe('toScaled', () => {
  it('parses decimals exactly', () => {
    expect(toScaled('7.5')).toBe(750)
    expect(toScaled(8.25)).toBe(825)
    expect(toScaled('8,25')).toBe(825)
    expect(toScaled(0.1 + 0.2)).toBe(30)
    expect(toScaled('1234.565')).toBe(123457)
    expect(toScaled('-1.005')).toBe(-101)
    expect(toScaled(null)).toBe(0)
  })
  it('rejects garbage', () => {
    expect(() => toScaled('abc')).toThrow()
    expect(() => toScaled('1.2.3')).toThrow()
  })
})

describe('divRound', () => {
  it('rounds half away from zero', () => {
    expect(divRound(5, 10)).toBe(1)
    expect(divRound(4, 10)).toBe(0)
    expect(divRound(-5, 10)).toBe(-1)
  })
})

describe('calculateSalary', () => {
  it('matches the spec example: 200h × 30 zł, 12% tax', () => {
    expect(calculateSalaryFromValues(200, 30, 12)).toEqual({ grossCents: 600000, taxCents: 72000, netCents: 528000 })
  })
  it('handles different hourly rates', () => {
    expect(calculateSalaryFromValues(160, 25.5, 12).grossCents).toBe(408000)
    expect(calculateSalaryFromValues(160, 42.37, 0).netCents).toBe(677920)
  })
  it('handles different tax percentages', () => {
    expect(calculateSalaryFromValues(100, 30, 0).taxCents).toBe(0)
    expect(calculateSalaryFromValues(100, 30, 17.75).taxCents).toBe(53250)
    expect(calculateSalaryFromValues(100, 30, 100).netCents).toBe(0)
  })
  it('handles decimal hours without float errors', () => {
    // 7.5 + 8.25 = 15.75 h × 33.33 = 524.9475 -> 524.95
    const r = calculateSalaryFromValues('15.75', '33.33', '12')
    expect(r.grossCents).toBe(52495)
    // 524.95 × 12% = 62.994 -> 62.99
    expect(r.taxCents).toBe(6299)
    expect(r.netCents).toBe(46196)
    // classic float trap: 0.1 h × 3 zł
    expect(calculateSalaryFromValues(0.1 + 0.2, 10, 0).grossCents).toBe(300)
  })
  it('zero hours gives zero salary', () => {
    expect(calculateSalary({ hoursH: 0, rateCents: 3000, taxBp: 1200 })).toEqual({ grossCents: 0, taxCents: 0, netCents: 0 })
  })
  it('gross = tax + net always', () => {
    for (let h = 1; h < 500; h += 7.25) {
      const r = calculateSalaryFromValues(h, 31.17, 12.5)
      expect(r.taxCents + r.netCents).toBe(r.grossCents)
    }
  })
})

describe('scaledToString', () => {
  it('formats', () => {
    expect(scaledToString(123456)).toBe('1234.56')
    expect(scaledToString(5)).toBe('0.05')
    expect(scaledToString(-5)).toBe('-0.05')
  })
})
