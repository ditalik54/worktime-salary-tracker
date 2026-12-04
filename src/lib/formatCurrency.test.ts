import { describe, expect, it } from 'vitest'
import { formatCents } from './format'

const norm = (s: string) => s.replace(/\s/g, ' ')

describe('currency formatting (Intl.NumberFormat + ISO 4217 minor units)', () => {
  it('PLN keeps two decimals and the zł symbol', () => expect(norm(formatCents(123456, 'PLN'))).toBe('1 234,56 zł'))
  it('EUR', () => expect(norm(formatCents(100, 'EUR'))).toBe('1,00 €'))
  it('UAH', () => expect(norm(formatCents(2310000, 'UAH'))).toBe('23 100,00 ₴'))
  it('ISK has no decimals', () => expect(norm(formatCents(123456, 'ISK'))).toBe('1 235 kr'))
  it('HUF uses the ISO minor unit (2), not the CLDR cash rounding', () => expect(norm(formatCents(123456, 'HUF'))).toBe('1 234,56 Ft'))
  it('negative amounts', () => expect(norm(formatCents(-5000, 'GBP'))).toBe('−50,00 £'))
})
