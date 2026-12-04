import { monthKey, type ISODate } from './dates'
import { calculateSalary, toScaled } from './money'
import type { Numeric, PayPeriod, WorkEntry, WorkObject } from '../types/db'

export interface RateSource {
  /** stored pay periods, each with its snapshot */
  periods: Array<
    Pick<PayPeriod, 'period_start' | 'period_end' | 'hourly_rate_snapshot' | 'tax_percentage_snapshot'> &
      Partial<Pick<PayPeriod, 'contract_type' | 'tax_status' | 'gross_salary' | 'tax_amount'>>
  >
  /** fallback for dates without a stored period */
  hourlyRate: Numeric
  taxPercentage: Numeric
}

/**
 * Rate (cents) and deduction rate (basis points) that apply to a given work date.
 * For tax-engine periods the deduction rate is the period's effective rate
 * (employee deductions ÷ gross), so per-month and per-object splits stay consistent
 * with the stored period totals. An entry's own hourly rate (object rate) wins.
 */
export function rateForDate(date: ISODate, src: RateSource, entryRate?: Numeric | null): { rateCents: number; taxBp: number } {
  const p = src.periods.find((x) => x.period_start <= date && date <= x.period_end)
  const own = entryRate !== null && entryRate !== undefined ? toScaled(entryRate) : null
  if (p) {
    let taxBp = toScaled(p.tax_percentage_snapshot)
    const gross = toScaled(p.gross_salary ?? 0)
    if (p.contract_type && p.contract_type !== 'manual' && (p.tax_status === 'full' || p.tax_status === 'partial') && gross > 0) {
      taxBp = Math.round((toScaled(p.tax_amount ?? 0) * 10_000) / gross)
    }
    return { rateCents: own ?? toScaled(p.hourly_rate_snapshot), taxBp }
  }
  return { rateCents: own ?? toScaled(src.hourlyRate), taxBp: toScaled(src.taxPercentage) }
}

export interface MoneyTotals {
  hoursH: number
  grossCents: number
  taxCents: number
  netCents: number
}

const emptyTotals = (): MoneyTotals => ({ hoursH: 0, grossCents: 0, taxCents: 0, netCents: 0 })

/**
 * Totals for a set of entries. Hours are summed per (rate, tax) group first,
 * then the salary formula is applied once per group, exactly like the
 * database does for a pay period.
 */
export function totalsFor(entries: Array<Pick<WorkEntry, 'work_date' | 'hours'> & { hourly_rate?: Numeric | null }>, src: RateSource): MoneyTotals {
  const groups = new Map<string, { rateCents: number; taxBp: number; hoursH: number }>()
  for (const e of entries) {
    const r = rateForDate(e.work_date, src, e.hourly_rate)
    const k = `${r.rateCents}|${r.taxBp}`
    const g = groups.get(k) ?? { ...r, hoursH: 0 }
    g.hoursH += toScaled(e.hours)
    groups.set(k, g)
  }
  const t = emptyTotals()
  for (const g of groups.values()) {
    const s = calculateSalary(g)
    t.hoursH += g.hoursH
    t.grossCents += s.grossCents
    t.taxCents += s.taxCents
    t.netCents += s.netCents
  }
  return t
}

export interface MonthStat extends MoneyTotals {
  month: string
  days: number
}

export function monthlyStats(entries: WorkEntry[], src: RateSource): MonthStat[] {
  const byMonth = new Map<string, WorkEntry[]>()
  for (const e of entries) {
    const k = monthKey(e.work_date)
    const list = byMonth.get(k) ?? []
    list.push(e)
    byMonth.set(k, list)
  }
  return [...byMonth.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([month, list]) => ({
      month,
      days: new Set(list.map((e) => e.work_date)).size,
      ...totalsFor(list, src),
    }))
}

/** Fill gaps so charts show every month between first and last key. */
export function fillMonths<T extends { month: string }>(rows: T[], make: (month: string) => T, from?: string, to?: string): T[] {
  if (!rows.length && !(from && to)) return rows
  const start = from ?? rows[0].month
  const end = to ?? rows[rows.length - 1].month
  const map = new Map(rows.map((r) => [r.month, r]))
  const out: T[] = []
  let [y, m] = start.split('-').map(Number)
  const [ey, em] = end.split('-').map(Number)
  while (y < ey || (y === ey && m <= em)) {
    const k = `${y}-${String(m).padStart(2, '0')}`
    out.push(map.get(k) ?? make(k))
    m += 1
    if (m > 12) {
      m = 1
      y += 1
    }
  }
  return out
}

export interface ObjectStat extends MoneyTotals {
  objectId: string
  name: string
  status: WorkObject['status'] | 'unknown'
  entries: number
}

export function objectStats(entries: WorkEntry[], objects: WorkObject[], src: RateSource): ObjectStat[] {
  const byObj = new Map<string, WorkEntry[]>()
  for (const e of entries) {
    const list = byObj.get(e.work_object_id) ?? []
    list.push(e)
    byObj.set(e.work_object_id, list)
  }
  const names = new Map(objects.map((o) => [o.id, o]))
  return [...byObj.entries()]
    .map(([objectId, list]) => {
      const o = names.get(objectId)
      return {
        objectId,
        name: o?.name ?? 'Невідомий об’єкт',
        status: o?.status ?? ('unknown' as const),
        entries: list.length,
        ...totalsFor(list, src),
      }
    })
    .sort((a, b) => b.hoursH - a.hoursH)
}

export interface DayGroup {
  date: ISODate
  entries: WorkEntry[]
  totalH: number
}

/** Group entries by day (newest first) with daily totals. */
export function groupByDay(entries: WorkEntry[]): DayGroup[] {
  const map = new Map<string, WorkEntry[]>()
  for (const e of entries) {
    const list = map.get(e.work_date) ?? []
    list.push(e)
    map.set(e.work_date, list)
  }
  return [...map.entries()]
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([date, list]) => ({
      date,
      entries: list.sort((a, b) => (a.created_at < b.created_at ? -1 : 1)),
      totalH: list.reduce((acc, e) => acc + toScaled(e.hours), 0),
    }))
}

export interface EntryFilter {
  from?: ISODate
  to?: ISODate
  objectId?: string
  search?: string
}

export function filterEntries(entries: WorkEntry[], filter: EntryFilter, objects: WorkObject[]): WorkEntry[] {
  const q = filter.search?.trim().toLowerCase()
  const names = new Map(objects.map((o) => [o.id, `${o.name} ${o.address ?? ''}`.toLowerCase()]))
  return entries.filter((e) => {
    if (filter.from && e.work_date < filter.from) return false
    if (filter.to && e.work_date > filter.to) return false
    if (filter.objectId && e.work_object_id !== filter.objectId) return false
    if (q) {
      const hay = `${e.comment ?? ''} ${names.get(e.work_object_id) ?? ''} ${e.work_date}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })
}

export function sumHoursH(entries: Array<Pick<WorkEntry, 'hours'>>): number {
  return entries.reduce((acc, e) => acc + toScaled(e.hours), 0)
}
