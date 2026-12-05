import { toScaled } from './money'
import { formatHoursH } from './format'
import { parseISO } from './dates'
import type { PayPeriod, WorkEntry, WorkObject } from '../types/db'

/** "2026-10-11" -> "11.10.26" */
export function shortDate(iso: string): string {
  const { year, month, day } = parseISO(iso.slice(0, 10))
  return `${String(day).padStart(2, '0')}.${String(month).padStart(2, '0')}.${String(year).slice(-2)}`
}

/**
 * Official per-location report for a pay period:
 *
 *   11.10.26–10.11.26
 *   Tim P85380 STC — 85,5
 *   Tim 7380 Vargen — 40
 *
 * One line per location, never a combined total, never black hours
 * (they are not work entries, so they cannot get in here).
 */
export function generatePeriodReport(
  period: Pick<PayPeriod, 'period_start' | 'period_end'>,
  entries: Pick<WorkEntry, 'work_object_id' | 'work_date' | 'hours'>[],
  objects: Pick<WorkObject, 'id' | 'name'>[],
): string {
  const hoursByObject = new Map<string, number>()
  for (const e of entries) {
    if (e.work_date < period.period_start || e.work_date > period.period_end) continue
    hoursByObject.set(e.work_object_id, (hoursByObject.get(e.work_object_id) ?? 0) + toScaled(e.hours))
  }
  const names = new Map(objects.map((o) => [o.id, o.name]))
  const lines = [...hoursByObject.entries()]
    .filter(([, h]) => h > 0)
    .map(([id, h]) => ({ name: names.get(id) ?? 'Обʼєкт', h }))
    .sort((a, b) => a.name.localeCompare(b.name, 'uk', { numeric: true }))
    .map(({ name, h }) => `Tim ${name} — ${formatHoursH(h, false)}`)
  return [`${shortDate(period.period_start)}–${shortDate(period.period_end)}`, ...lines].join('\n')
}

/** Stored (edited) report if there is one, otherwise the generated one. */
export function periodReport(
  period: Pick<PayPeriod, 'period_start' | 'period_end' | 'report_text'>,
  entries: Pick<WorkEntry, 'work_object_id' | 'work_date' | 'hours'>[],
  objects: Pick<WorkObject, 'id' | 'name'>[],
): { text: string; edited: boolean } {
  if (period.report_text) return { text: period.report_text, edited: true }
  return { text: generatePeriodReport(period, entries, objects), edited: false }
}
