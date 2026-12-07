import { toCsv } from './csv'
import { scaledToString, toScaled } from './money'
import { monthlyStats, objectStats, type RateSource } from './stats'
import { PAYMENT_STATUS_LABEL, PAYMENT_TYPE_LABEL } from './payments'
import { remainingCents } from './selectors'
import type { Numeric, PayPeriod, SalaryPayment, WorkEntry, WorkObject } from '../types/db'
import { monthKey } from './dates'

/** Decimal with comma, e.g. 1234.5 -> "1234,50" (matches the ';' delimiter used by Excel in PL/UA locales). */
const dec = (v: Numeric) => scaledToString(toScaled(v)).replace('.', ',')
const decS = (scaled: number) => scaledToString(scaled).replace('.', ',')

export function entriesCsv(entries: WorkEntry[], objects: WorkObject[]): string {
  const names = new Map(objects.map((o) => [o.id, o.name]))
  const rows = [...entries]
    .sort((a, b) => (a.work_date < b.work_date ? -1 : a.work_date > b.work_date ? 1 : 0))
    .map((e) => [e.work_date, names.get(e.work_object_id) ?? '', dec(e.hours), e.comment ?? ''])
  return toCsv(['Дата', "Об'єкт", 'Години', 'Коментар'], rows)
}

export function monthlyReportCsv(month: string, entries: WorkEntry[], objects: WorkObject[]): string {
  return entriesCsv(entries.filter((e) => monthKey(e.work_date) === month), objects)
}

export function monthlySummaryCsv(entries: WorkEntry[], src: RateSource): string {
  const rows = monthlyStats(entries, src).map((m) => [m.month, m.days, decS(m.hoursH), decS(m.grossCents), decS(m.taxCents), decS(m.netCents)])
  return toCsv(['Місяць', 'Робочих днів', 'Години', 'Брутто', 'Податок', 'Нетто'], rows)
}

export function objectStatsCsv(entries: WorkEntry[], objects: WorkObject[], src: RateSource): string {
  const stats = objectStats(entries, objects, src)
  const rows = stats.map((s) => [s.name, s.status === 'archived' ? 'Архів' : 'Активний', s.entries, decS(s.hoursH), decS(s.grossCents), decS(s.netCents)])
  return toCsv(["Об'єкт", 'Статус', 'Записів', 'Години', 'Брутто', 'Нетто'], rows)
}

export function salaryHistoryCsv(periods: PayPeriod[]): string {
  // the holiday fund column only matters for Swedish periods
  const holiday = periods.some((p) => p.work_country === 'SE')
  const rows = [...periods]
    .sort((a, b) => (a.period_start < b.period_start ? -1 : 1))
    .map((p) => [
      p.period_start,
      p.period_end,
      p.payment_date ?? '',
      dec(p.total_hours),
      dec(p.hourly_rate_snapshot),
      dec(p.tax_percentage_snapshot),
      dec(p.gross_salary),
      dec(p.tax_amount),
      dec(p.net_salary),
      dec(p.paid_amount),
      dec(p.black_hours ?? 0),
      dec(p.actual_total ?? p.net_salary),
      ...(holiday ? [dec(p.holiday_pay ?? 0)] : []),
      decS(remainingCents(p)),
      PAYMENT_STATUS_LABEL[p.status],
      p.is_finalized ? 'Так' : 'Ні',
      p.currency,
    ])
  return toCsv(
    ['Початок', 'Кінець', 'Дата виплати', 'Години', 'Ставка', 'Податок %', 'Брутто', 'Податок', 'Нетто', 'Виплачено', 'Додаткові години', 'До виплати', ...(holiday ? ['Відпускні 13% (накопичено)'] : []), 'Залишок', 'Статус', 'Закритий', 'Валюта'],
    rows,
  )
}

export function paymentsCsv(payments: SalaryPayment[], periods: PayPeriod[]): string {
  const byId = new Map(periods.map((p) => [p.id, p]))
  const rows = [...payments]
    .sort((a, b) => (a.payment_date < b.payment_date ? -1 : 1))
    .map((p) => {
      const per = byId.get(p.pay_period_id)
      return [p.payment_date, PAYMENT_TYPE_LABEL[p.payment_type], dec(p.amount), per ? `${per.period_start} — ${per.period_end}` : '', p.comment ?? '']
    })
  return toCsv(['Дата', 'Тип', 'Сума', 'Період', 'Коментар'], rows)
}
