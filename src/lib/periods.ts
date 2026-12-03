import { addDays, daysInMonth, parseISO, shiftMonth, toISO, type ISODate } from './dates'

/**
 * Pay period rules.
 *
 * A period starts on `startDay` of a month and ends the day before
 * `startDay` of the next month. With the default startDay = 10:
 *   Jan 10 – Feb 9, Feb 10 – Mar 9, Mar 10 – Apr 9 …
 * The start day always belongs to the NEW period. Intervals never overlap.
 */
export interface PeriodRule {
  /** 1..28 */
  startDay: number
  /** 1..31, clamped to the month length */
  paymentDay: number
}

export interface PeriodRange {
  start: ISODate
  end: ISODate
}

export const DEFAULT_RULE: PeriodRule = { startDay: 10, paymentDay: 25 }

function clampDay(year: number, month: number, day: number): number {
  return Math.min(Math.max(1, day), daysInMonth(year, month))
}

/** Start date of the period that begins in (year, month). */
function periodStartIn(year: number, month: number, startDay: number): ISODate {
  return toISO(year, month, clampDay(year, month, startDay))
}

/** The rule-based period containing `date`. */
export function periodForDate(date: ISODate, rule: PeriodRule = DEFAULT_RULE): PeriodRange {
  const { year, month } = parseISO(date)
  const thisStart = periodStartIn(year, month, rule.startDay)
  let startYM = { year, month }
  if (date < thisStart) startYM = shiftMonth(year, month, -1)
  const start = periodStartIn(startYM.year, startYM.month, rule.startDay)
  const next = shiftMonth(startYM.year, startYM.month, 1)
  const end = addDays(periodStartIn(next.year, next.month, rule.startDay), -1)
  return { start, end }
}

export function nextPeriod(period: PeriodRange, rule: PeriodRule = DEFAULT_RULE): PeriodRange {
  return periodForDate(addDays(period.end, 1), rule)
}

export function previousPeriod(period: PeriodRange, rule: PeriodRule = DEFAULT_RULE): PeriodRange {
  return periodForDate(addDays(period.start, -1), rule)
}

/**
 * Payment date for a period: the first `paymentDay` that falls on or after
 * the period end (clamped to the month length, e.g. 31 -> Feb 28).
 * Default: period Jan 10 – Feb 9 is paid on Feb 25.
 */
export function paymentDateFor(period: PeriodRange, paymentDay: number): ISODate {
  const { year, month } = parseISO(period.end)
  let candidate = toISO(year, month, clampDay(year, month, paymentDay))
  if (candidate < period.end) {
    const n = shiftMonth(year, month, 1)
    candidate = toISO(n.year, n.month, clampDay(n.year, n.month, paymentDay))
  }
  return candidate
}

/** All rule-based periods intersecting [from, to]. */
export function listPeriods(from: ISODate, to: ISODate, rule: PeriodRule = DEFAULT_RULE): PeriodRange[] {
  const result: PeriodRange[] = []
  let p = periodForDate(from, rule)
  while (p.start <= to) {
    result.push(p)
    p = nextPeriod(p, rule)
  }
  return result
}

/**
 * Build the period timeline for [from, to], respecting periods already
 * stored in the database (they may come from an older start-day rule).
 * Stored ranges are kept as-is; rule-based ranges are clipped so they never
 * overlap a stored one.
 */
export function buildTimeline(
  from: ISODate,
  to: ISODate,
  rule: PeriodRule,
  stored: PeriodRange[],
): Array<PeriodRange & { stored: boolean }> {
  const sorted = [...stored].sort((a, b) => (a.start < b.start ? -1 : 1))
  const result: Array<PeriodRange & { stored: boolean }> = []
  const containing = (d: ISODate) => sorted.find((s) => s.start <= d && d <= s.end)

  const firstStored = containing(from)
  let cursor = firstStored ? firstStored.start : periodForDate(from, rule).start
  // If the rule start lies inside an earlier stored period, begin after it.
  const overlapping = containing(cursor)
  if (overlapping) cursor = overlapping.start

  let guard = 0
  while (cursor <= to && guard++ < 10_000) {
    const s = containing(cursor)
    if (s) {
      result.push({ ...s, stored: true })
      cursor = addDays(s.end, 1)
      continue
    }
    let end = periodForDate(cursor, rule).end
    const nextStored = sorted.find((x) => x.start > cursor && x.start <= end)
    if (nextStored) end = addDays(nextStored.start, -1)
    result.push({ start: cursor, end, stored: false })
    cursor = addDays(end, 1)
  }
  return result.filter((p) => p.end >= from)
}

/** The period containing `date`, respecting stored periods. */
export function resolvePeriod(date: ISODate, rule: PeriodRule, stored: PeriodRange[]): PeriodRange {
  const t = buildTimeline(date, date, rule, stored)
  const hit = t.find((p) => p.start <= date && date <= p.end)
  if (!hit) throw new Error(`No period for ${date}`)
  return { start: hit.start, end: hit.end }
}
