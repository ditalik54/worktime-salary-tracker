/**
 * Calendar-date helpers working on ISO "YYYY-MM-DD" strings.
 *
 * Work dates are calendar days, not instants, so all arithmetic is done in
 * UTC on midnight values. This makes results independent of the browser's
 * time zone and daylight-saving changes.
 */

export type ISODate = string

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/

export function isValidISODate(value: string): boolean {
  const m = ISO_RE.exec(value)
  if (!m) return false
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  return mo >= 1 && mo <= 12 && d >= 1 && d <= daysInMonth(y, mo)
}

export function parseISO(value: ISODate): { year: number; month: number; day: number } {
  const m = ISO_RE.exec(value)
  if (!m || !isValidISODate(value)) throw new Error(`Invalid date: ${value}`)
  return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) }
}

/** month is 1-based */
export function toISO(year: number, month: number, day: number): ISODate {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
}

/** month is 1-based */
export function daysInMonth(year: number, month: number): number {
  return [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]
}

/** Shift (year, month) by n months; month is 1-based. */
export function shiftMonth(year: number, month: number, n: number): { year: number; month: number } {
  const idx = year * 12 + (month - 1) + n
  return { year: Math.floor(idx / 12), month: (((idx % 12) + 12) % 12) + 1 }
}

export function addDays(date: ISODate, n: number): ISODate {
  const { year, month, day } = parseISO(date)
  const t = Date.UTC(year, month - 1, day) + n * 86_400_000
  const d = new Date(t)
  return toISO(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate())
}

export function diffDays(a: ISODate, b: ISODate): number {
  const pa = parseISO(a)
  const pb = parseISO(b)
  return Math.round((Date.UTC(pa.year, pa.month - 1, pa.day) - Date.UTC(pb.year, pb.month - 1, pb.day)) / 86_400_000)
}

export function compareISO(a: ISODate, b: ISODate): number {
  return a < b ? -1 : a > b ? 1 : 0
}

export function minISO(a: ISODate, b: ISODate): ISODate {
  return a <= b ? a : b
}

export function maxISO(a: ISODate, b: ISODate): ISODate {
  return a >= b ? a : b
}

/** Today's calendar date in the user's local time zone (or the zone given). */
export function todayISO(now: Date = new Date(), timeZone?: string): ISODate {
  if (timeZone) {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
    return parts
  }
  return toISO(now.getFullYear(), now.getMonth() + 1, now.getDate())
}

/** "2027-01" */
export function monthKey(date: ISODate): string {
  return date.slice(0, 7)
}

export function monthRange(key: string): { start: ISODate; end: ISODate } {
  const [y, m] = key.split('-').map(Number)
  return { start: toISO(y, m, 1), end: toISO(y, m, daysInMonth(y, m)) }
}

export function isBetween(date: ISODate, start: ISODate, end: ISODate): boolean {
  return date >= start && date <= end
}
