/**
 * Exact decimal arithmetic for money and hours.
 *
 * Every value is held as an integer in hundredths:
 *  - money in grosze/cents (12.34 zł -> 1234)
 *  - hours in 1/100 h      (7.5 h    -> 750)
 *  - percentages in basis points (12.5 % -> 1250)
 * Products stay far below Number.MAX_SAFE_INTEGER for realistic values,
 * so no floating-point rounding errors can creep in.
 */

/** Parse a decimal (number or string) into an integer scaled by 10^scale, rounding half up. */
export function toScaled(value: number | string | null | undefined, scale = 2): number {
  if (value === null || value === undefined || value === '') return 0
  let str = typeof value === 'number' ? numberToPlainString(value) : value.trim().replace(',', '.')
  if (!/^[-+]?\d*(\.\d*)?$/.test(str) || str === '.' || str === '' || str === '-' || str === '+') {
    throw new Error(`Invalid decimal value: ${String(value)}`)
  }
  let negative = false
  if (str.startsWith('-')) {
    negative = true
    str = str.slice(1)
  } else if (str.startsWith('+')) {
    str = str.slice(1)
  }
  const [intPart = '0', fracPart = ''] = str.split('.')
  const padded = (fracPart + '0'.repeat(scale + 1)).slice(0, scale + 1)
  const kept = padded.slice(0, scale)
  const next = Number(padded[scale])
  let result = Number(intPart || '0') * 10 ** scale + Number(kept || '0')
  if (next >= 5) result += 1
  return negative ? -result : result
}

function numberToPlainString(n: number): string {
  if (!Number.isFinite(n)) throw new Error(`Invalid number: ${n}`)
  // Avoid exponent notation for tiny/huge numbers
  const s = String(n)
  if (!/e/i.test(s)) return s
  return n.toFixed(10)
}

/** Integer division rounded half away from zero. */
export function divRound(numerator: number, denominator: number): number {
  if (denominator === 0) throw new Error('Division by zero')
  const sign = Math.sign(numerator) * Math.sign(denominator)
  const a = Math.abs(numerator)
  const b = Math.abs(denominator)
  const q = Math.floor((2 * a + b) / (2 * b))
  return sign * q
}

/** Convert integer hundredths back to a JS number (for display or charts only). */
export function fromScaled(value: number, scale = 2): number {
  return value / 10 ** scale
}

/** Convert integer hundredths to a fixed decimal string, e.g. 123456 -> "1234.56". */
export function scaledToString(value: number, scale = 2): string {
  const negative = value < 0
  const abs = Math.abs(value)
  const int = Math.floor(abs / 10 ** scale)
  const frac = String(abs % 10 ** scale).padStart(scale, '0')
  return `${negative ? '-' : ''}${int}${scale > 0 ? '.' + frac : ''}`
}

export interface SalaryInput {
  /** total hours in hundredths */
  hoursH: number
  /** hourly rate in cents */
  rateCents: number
  /** tax percentage in basis points */
  taxBp: number
}

export interface SalaryResult {
  grossCents: number
  taxCents: number
  netCents: number
}

/**
 * gross = total_hours × hourly_rate
 * tax   = gross × tax_percentage / 100
 * net   = gross − tax
 * Each monetary value is rounded to 2 decimal places (half up).
 */
export function calculateSalary({ hoursH, rateCents, taxBp }: SalaryInput): SalaryResult {
  const grossCents = divRound(hoursH * rateCents, 100)
  const taxCents = divRound(grossCents * taxBp, 10_000)
  return { grossCents, taxCents, netCents: grossCents - taxCents }
}

/** Convenience wrapper that accepts human values (numbers or strings). */
export function calculateSalaryFromValues(
  hours: number | string,
  hourlyRate: number | string,
  taxPercentage: number | string,
): SalaryResult {
  return calculateSalary({
    hoursH: toScaled(hours),
    rateCents: toScaled(hourlyRate),
    taxBp: toScaled(taxPercentage),
  })
}

export function sumScaled(values: Array<number | string>, scale = 2): number {
  return values.reduce<number>((acc, v) => acc + toScaled(v, scale), 0)
}
