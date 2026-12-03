import { useMemo, useState } from 'react'
import { Download } from 'lucide-react'
import { useData } from '../context/DataContext'
import { PageState } from '../components/PageState'
import { PageHeader } from '../components/ui/PageHeader'
import { Card, CardHeader } from '../components/ui/Card'
import { StatCard } from '../components/ui/StatCard'
import { Input, Select } from '../components/ui/Field'
import { Button } from '../components/ui/Button'
import { Segmented } from '../components/ui/Segmented'
import { EmptyState } from '../components/ui/Feedback'
import { DistributionBars, EarningsChart, HoursChart } from '../components/charts/Charts'
import { fillMonths, filterEntries, monthlyStats, objectStats, totalsFor } from '../lib/stats'
import { formatCents, formatHoursH, formatMonthKey, formatMonthShort, formatPeriod, formatDate } from '../lib/format'
import { monthKey, monthRange, shiftMonth } from '../lib/dates'
import { toScaled } from '../lib/money'
import { downloadCsv } from '../lib/csv'
import { monthlySummaryCsv, objectStatsCsv } from '../lib/exports'

type Mode = 'month' | 'year' | 'range' | 'all'

export default function Statistics() {
  return (
    <PageState>
      <StatisticsContent />
    </PageState>
  )
}

function StatisticsContent() {
  const { entries, objects, periods, rateSource, currency, today } = useData()
  const [mode, setMode] = useState<Mode>('year')
  const [month, setMonth] = useState(monthKey(today))
  const [year, setYear] = useState(today.slice(0, 4))
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [objectId, setObjectId] = useState('')

  const years = useMemo(() => {
    const set = new Set(entries.map((e) => e.work_date.slice(0, 4)))
    set.add(today.slice(0, 4))
    return [...set].sort().reverse()
  }, [entries, today])

  const range = useMemo((): { from?: string; to?: string } => {
    if (mode === 'month' && month) {
      const r = monthRange(month)
      return { from: r.start, to: r.end }
    }
    if (mode === 'year') return { from: `${year}-01-01`, to: `${year}-12-31` }
    if (mode === 'range') return { from: from || undefined, to: to || undefined }
    return {}
  }, [mode, month, year, from, to])

  const filtered = useMemo(() => filterEntries(entries, { ...range, objectId: objectId || undefined }, objects), [entries, range, objectId, objects])
  const totals = useMemo(() => totalsFor(filtered, rateSource), [filtered, rateSource])
  const months = useMemo(() => {
    const rows = monthlyStats(filtered, rateSource)
    const fromKey = range.from ? monthKey(range.from) : undefined
    const toKey = range.to ? monthKey(range.to) : undefined
    return fillMonths(rows, (m) => ({ month: m, hoursH: 0, grossCents: 0, taxCents: 0, netCents: 0, days: 0 }), fromKey ?? rows[0]?.month, toKey ?? rows[rows.length - 1]?.month)
  }, [filtered, rateSource, range])
  const byObject = useMemo(() => objectStats(filtered, objects, rateSource), [filtered, objects, rateSource])

  // Headline numbers independent of filters
  const head = useMemo(() => {
    const cur = monthKey(today)
    const prev = shiftMonth(Number(today.slice(0, 4)), Number(today.slice(5, 7)), -1)
    const prevKey = `${prev.year}-${String(prev.month).padStart(2, '0')}`
    const sel = objectId ? entries.filter((e) => e.work_object_id === objectId) : entries
    const all = totalsFor(sel, rateSource)
    return {
      thisMonth: totalsFor(sel.filter((e) => monthKey(e.work_date) === cur), rateSource).hoursH,
      lastMonth: totalsFor(sel.filter((e) => monthKey(e.work_date) === prevKey), rateSource).hoursH,
      all,
    }
  }, [entries, objectId, rateSource, today])

  const periodRows = useMemo(
    () =>
      [...periods]
        .filter((p) => (!range.from || p.period_end >= range.from) && (!range.to || p.period_start <= range.to))
        .sort((a, b) => (a.period_start < b.period_start ? -1 : 1)),
    [periods, range],
  )

  const diff = head.thisMonth - head.lastMonth

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Статистика"
        subtitle="Аналітика годин і заробітку з реальних записів"
        actions={
          <>
            <Button variant="secondary" icon={<Download className="size-4" />} disabled={!filtered.length} onClick={() => downloadCsv('miesiaczna-statystyka.csv', monthlySummaryCsv(filtered, rateSource))}>
              По місяцях CSV
            </Button>
            <Button variant="secondary" icon={<Download className="size-4" />} disabled={!filtered.length} onClick={() => downloadCsv('obiekty-statystyka.csv', objectStatsCsv(filtered, objects, rateSource))}>
              По об'єктах CSV
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Години цього місяця" value={formatHoursH(head.thisMonth)} tone="accent" hint={diff === 0 ? 'як минулого місяця' : `${diff > 0 ? '+' : '−'}${formatHoursH(Math.abs(diff))} до минулого`} />
        <StatCard label="Години минулого місяця" value={formatHoursH(head.lastMonth)} />
        <StatCard label="Години за весь час" value={formatHoursH(head.all.hoursH)} />
        <StatCard label="Заробіток за весь час" value={formatCents(head.all.netCents, currency)} hint={`брутто ${formatCents(head.all.grossCents, currency)}`} tone="success" />
      </div>

      <Card className="mt-6 p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
          <div className="overflow-x-auto">
            <Segmented<Mode>
              value={mode}
              onChange={setMode}
              ariaLabel="Період аналізу"
              options={[
                { value: 'month', label: 'Місяць' },
                { value: 'year', label: 'Рік' },
                { value: 'range', label: 'Діапазон' },
                { value: 'all', label: 'Весь час' },
              ]}
            />
          </div>
          <div className="grid flex-1 gap-3 sm:grid-cols-3">
            {mode === 'month' && <Input label="Місяць" type="month" value={month} onChange={(e) => setMonth(e.target.value)} />}
            {mode === 'year' && (
              <Select label="Рік" value={year} onChange={(e) => setYear(e.target.value)}>
                {years.map((y) => (
                  <option key={y}>{y}</option>
                ))}
              </Select>
            )}
            {mode === 'range' && (
              <>
                <Input label="Від" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
                <Input label="До" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
              </>
            )}
            <Select label="Об'єкт" value={objectId} onChange={(e) => setObjectId(e.target.value)}>
              <option value="">Усі об'єкти</option>
              {objects.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                  {o.status === 'archived' ? ' (архів)' : ''}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <div className="tabular mt-4 grid grid-cols-2 gap-x-6 gap-y-2 border-t border-line pt-4 text-sm sm:grid-cols-4">
          <Kv label="Години" value={formatHoursH(totals.hoursH)} />
          <Kv label="Брутто" value={formatCents(totals.grossCents, currency)} />
          <Kv label="Податок" value={formatCents(totals.taxCents, currency)} />
          <Kv label="Нетто" value={formatCents(totals.netCents, currency)} />
        </div>
      </Card>

      {!filtered.length ? (
        <Card className="mt-6">
          <EmptyState title="Немає даних за вибраний період" text="Змініть фільтри або додайте записи годин." />
        </Card>
      ) : (
        <>
          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <Card className="min-w-0">
              <CardHeader title="Години за місяцями" />
              <div className="p-3 sm:p-5">
                <HoursChart data={months.map((m) => ({ label: formatMonthShort(m.month), hours: m.hoursH / 100 }))} />
              </div>
            </Card>
            <Card className="min-w-0">
              <CardHeader title="Брутто і нетто за місяцями" />
              <div className="p-3 pt-1 sm:p-5 sm:pt-1">
                <EarningsChart currency={currency} data={months.map((m) => ({ label: formatMonthShort(m.month), gross: m.grossCents / 100, net: m.netCents / 100 }))} />
              </div>
            </Card>
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader title="Години за об'єктами" />
              <div className="p-5">
                <DistributionBars
                  rows={byObject.map((o) => ({ key: o.objectId, name: o.name, value: o.hoursH, display: formatHoursH(o.hoursH), sub: `нетто ${formatCents(o.netCents, currency)}`, muted: o.status === 'archived' }))}
                />
              </div>
            </Card>
            <Card className="min-w-0">
              <CardHeader title="Заробіток за розрахунковими періодами" subtitle="Збережені розрахунки зі ставкою періоду" />
              <div className="p-3 pt-1 sm:p-5 sm:pt-1">
                {periodRows.length ? (
                  <EarningsChart
                    currency={currency}
                    data={periodRows.map((p) => ({ label: `${formatDate(p.period_start).slice(0, 5)}`, gross: toScaled(p.gross_salary) / 100, net: toScaled(p.net_salary) / 100 }))}
                  />
                ) : (
                  <p className="py-10 text-center text-sm text-muted">Немає періодів у вибраному діапазоні</p>
                )}
              </div>
            </Card>
          </div>

          <Card className="mt-6 overflow-hidden">
            <CardHeader title="Таблиця по місяцях" />
            <div className="mt-4 overflow-x-auto">
              <table className="tabular w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-y border-line bg-surface-2/40 text-left text-xs text-muted">
                    <th className="px-5 py-2.5 font-medium">Місяць</th>
                    <th className="px-3 py-2.5 text-right font-medium">Дні</th>
                    <th className="px-3 py-2.5 text-right font-medium">Години</th>
                    <th className="px-3 py-2.5 text-right font-medium">Брутто</th>
                    <th className="px-3 py-2.5 text-right font-medium">Податок</th>
                    <th className="px-5 py-2.5 text-right font-medium">Нетто</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {[...months].reverse().filter((m) => m.hoursH > 0).map((m) => (
                    <tr key={m.month}>
                      <td className="px-5 py-2.5">{formatMonthKey(m.month)}</td>
                      <td className="px-3 py-2.5 text-right">{m.days}</td>
                      <td className="px-3 py-2.5 text-right">{formatHoursH(m.hoursH, false)}</td>
                      <td className="px-3 py-2.5 text-right">{formatCents(m.grossCents, currency)}</td>
                      <td className="px-3 py-2.5 text-right text-muted">{formatCents(m.taxCents, currency)}</td>
                      <td className="px-5 py-2.5 text-right font-semibold">{formatCents(m.netCents, currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          {periodRows.length > 0 && (
            <p className="mt-3 text-xs text-faint">
              Періоди: {formatPeriod(periodRows[0].period_start, periodRows[periodRows.length - 1].period_end)}. Заробіток за місяцями рахується за ставкою періоду, до якого належить кожен день.
            </p>
          )}
        </>
      )}
    </div>
  )
}

function Kv({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2 sm:block">
      <p className="text-xs text-faint">{label}</p>
      <p className="font-semibold">{value}</p>
    </div>
  )
}
