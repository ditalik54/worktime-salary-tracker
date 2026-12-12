import { addDays, compareISO, isValidISODate, parseISO } from './dates'
import { toScaled } from './money'
import type { SickDay } from '../types/db'

export const MAX_SICK_DAYS = 182

/** Every date from `from` to `to` (inclusive); weekends left out when asked. */
export function sickDates(from: string, to: string, skipWeekends = false): string[] {
  if (!isValidISODate(from) || !isValidISODate(to) || compareISO(from, to) > 0) return []
  const out: string[] = []
  for (let d = from; compareISO(d, to) <= 0 && out.length <= MAX_SICK_DAYS; d = addDays(d, 1)) {
    if (skipWeekends && isWeekend(d)) continue
    out.push(d)
  }
  return out
}

function isWeekend(iso: string): boolean {
  const { year, month, day } = parseISO(iso)
  const wd = new Date(Date.UTC(year, month - 1, day)).getUTCDay()
  return wd === 0 || wd === 6
}

export interface SickRange {
  from: string
  to: string
  days: number
  /** amount per day in cents (same for every day of the range) */
  perDayCents: number
  totalCents: number
  comment: string | null
  ids: string[]
}

/** Neighbouring days with the same amount and comment become one range (newest first). */
export function groupSickDays(rows: SickDay[]): SickRange[] {
  const sorted = [...rows].sort((a, b) => compareISO(a.sick_date, b.sick_date))
  const out: SickRange[] = []
  for (const r of sorted) {
    const cents = toScaled(r.amount)
    const last = out[out.length - 1]
    // a weekend gap (Fri -> Mon) still belongs to the same range
    const gap = last ? daysBetween(last.to, r.sick_date) : 0
    if (last && last.perDayCents === cents && last.comment === r.comment && gap >= 1 && gap <= 3 && (gap === 1 || onlyWeekendBetween(last.to, r.sick_date))) {
      last.to = r.sick_date
      last.days += 1
      last.totalCents += cents
      last.ids.push(r.id)
    } else {
      out.push({ from: r.sick_date, to: r.sick_date, days: 1, perDayCents: cents, totalCents: cents, comment: r.comment, ids: [r.id] })
    }
  }
  return out.reverse()
}

function daysBetween(a: string, b: string): number {
  const pa = parseISO(a)
  const pb = parseISO(b)
  return Math.round((Date.UTC(pb.year, pb.month - 1, pb.day) - Date.UTC(pa.year, pa.month - 1, pa.day)) / 86_400_000)
}

function onlyWeekendBetween(a: string, b: string): boolean {
  for (let d = addDays(a, 1); compareISO(d, b) < 0; d = addDays(d, 1)) if (!isWeekend(d)) return false
  return true
}
