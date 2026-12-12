import { useMemo, useState } from 'react'
import { Clock, Download, ImageUp, Pencil, Plus, Search, Thermometer, Trash2, X } from 'lucide-react'
import { ImportHoursModal } from '../components/forms/ImportHoursModal'
import { SickLeaveModal } from '../components/forms/SickLeaveModal'
import { useData } from '../context/DataContext'
import { useToast } from '../context/ToastContext'
import { useQuickAdd } from '../components/layout/QuickAdd'
import { PageState } from '../components/PageState'
import { PageHeader } from '../components/ui/PageHeader'
import { Card } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { Input, Select } from '../components/ui/Field'
import { EmptyState } from '../components/ui/Feedback'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { Badge } from '../components/ui/Badge'
import { filterEntries, groupByDay, totalsFor } from '../lib/stats'
import { formatCents, formatDate, formatHoursH, formatPeriod, pluralUk, weekdayShort } from '../lib/format'
import { currentPeriod } from '../lib/selectors'
import { toScaled } from '../lib/money'
import { downloadCsv } from '../lib/csv'
import { entriesCsv } from '../lib/exports'
import { groupSickDays, type SickRange } from '../lib/sick'
import type { WorkEntry } from '../types/db'

const PAGE_DAYS = 31

export default function WorkTime() {
  return (
    <PageState>
      <WorkTimeContent />
    </PageState>
  )
}

function WorkTimeContent() {
  const { entries, objects, periods, rule, today, removeEntry, rateSource, currency, settings, sickDays, removeSickDays } = useData()
  const { openEntry } = useQuickAdd()
  const toast = useToast()
  const [search, setSearch] = useState('')
  // all entries by default; a pay period narrows the list (value: 'start|end')
  const [month, setMonth] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [objectId, setObjectId] = useState('')
  const [toDelete, setToDelete] = useState<WorkEntry | null>(null)
  const [limit, setLimit] = useState(PAGE_DAYS)
  const [importing, setImporting] = useState(false)
  const [sickOpen, setSickOpen] = useState(false)
  const [sickToDelete, setSickToDelete] = useState<SickRange | null>(null)
  // sick leave with an amount per day: Poland (and anyone who already has such records)
  const showSick = settings?.work_country === 'PL' || sickDays.length > 0

  const range = useMemo(() => {
    if (from || to) return { from: from || undefined, to: to || undefined }
    if (month) {
      const [start, end] = month.split('|')
      const r = { start, end }
      return { from: r.start, to: r.end }
    }
    return {}
  }, [month, from, to])

  const sickRanges = useMemo(() => {
    const inRange = sickDays.filter((s) => (!range.from || s.sick_date >= range.from) && (!range.to || s.sick_date <= range.to))
    return groupSickDays(inRange)
  }, [sickDays, range])
  const filtered = useMemo(() => filterEntries(entries, { ...range, objectId: objectId || undefined, search }, objects), [entries, range, objectId, search, objects])
  const days = useMemo(() => groupByDay(filtered), [filtered])
  const totals = useMemo(() => totalsFor(filtered, rateSource), [filtered, rateSource])
  const objName = useMemo(() => new Map(objects.map((o) => [o.id, o])), [objects])
  const hasFilters = Boolean(search || objectId || from || to || month)
  const months = useMemo(() => {
    const now = currentPeriod(today, rule, periods)
    const list = periods.map((p) => ({ start: p.period_start, end: p.period_end }))
    if (!list.some((p) => p.start === now.start)) list.push({ start: now.start, end: now.end })
    return list.sort((a, b) => (a.start < b.start ? 1 : -1)).map((p) => ({ value: `${p.start}|${p.end}`, label: formatPeriod(p.start, p.end) + (p.start === now.start ? ' · поточний' : '') }))
  }, [periods, rule, today])

  const reset = () => {
    setSearch('')
    setObjectId('')
    setFrom('')
    setTo('')
    setMonth('')
  }

  const exportCsv = () => {
    const label = from || to ? `${from || 'start'}_${to || 'end'}` : month ? month.replace('|', '_') : 'all'
    downloadCsv(`robochi-hodyny_${label}.csv`, entriesCsv(filtered, objects))
  }

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Робочий час"
        subtitle="Усі записи годин з фільтрами і денними підсумками"
        actions={
          <>
            <Button variant="secondary" onClick={exportCsv} disabled={!filtered.length} icon={<Download className="size-4" />}>
              CSV
            </Button>
            <Button variant="secondary" onClick={() => setImporting(true)} icon={<ImageUp className="size-4" />}>
              Зі скріншота
            </Button>
            {showSick && (
              <Button variant="secondary" onClick={() => setSickOpen(true)} icon={<Thermometer className="size-4" />}>
                Лікарняний
              </Button>
            )}
            <Button onClick={() => openEntry()} icon={<Plus className="size-4" />}>
              Додати години
            </Button>
          </>
        }
      />

      <Card className="mb-4 p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-[1.4fr_1fr_1fr_1fr_1fr_auto] xl:items-end">
          <div className="relative sm:col-span-2 lg:col-span-3 xl:col-span-1">
            <Input label="Пошук" placeholder="Коментар або об'єкт" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
            <Search className="pointer-events-none absolute bottom-3 left-3 size-4 text-faint" />
          </div>
          <Select
            label="Період"
            value={month}
            onChange={(e) => {
              setMonth(e.target.value)
              setFrom('')
              setTo('')
            }}
          >
            <option value="">Усі періоди</option>
            {months.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </Select>
          <Select label="Об'єкт" value={objectId} onChange={(e) => setObjectId(e.target.value)}>
            <option value="">Усі об'єкти</option>
            {objects.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
                {o.status === 'archived' ? ' (архів)' : ''}
              </option>
            ))}
          </Select>
          <Input label="Від" type="date" value={from} onChange={(e) => { setFrom(e.target.value); setMonth('') }} />
          <Input label="До" type="date" value={to} onChange={(e) => { setTo(e.target.value); setMonth('') }} />
          <Button variant="ghost" onClick={reset} disabled={!hasFilters} icon={<X className="size-4" />} className="self-end">
            Скинути
          </Button>
        </div>
      </Card>

      <div className="mb-4 grid grid-cols-3 gap-3">
        <Summary label="Годин" value={formatHoursH(totals.hoursH)} />
        <Summary label="Днів" value={String(days.length)} />
        <Summary label="Брутто" value={formatCents(totals.grossCents, currency)} />
      </div>

      {showSick && sickRanges.length > 0 && (
        <Card className="mb-4 overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-line bg-surface-2/40 px-4 py-2.5 sm:px-5">
            <span className="flex items-center gap-2 text-sm font-semibold">
              <Thermometer className="size-4 text-muted" /> Лікарняні
            </span>
            <span className="tabular text-sm font-semibold">{formatCents(sickRanges.reduce((a, r) => a + r.totalCents, 0), currency)}</span>
          </div>
          <ul className="divide-y divide-line">
            {sickRanges.map((r) => (
              <li key={r.ids[0]} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">
                    {r.from === r.to ? formatDate(r.from) : `${formatDate(r.from)} – ${formatDate(r.to)}`}
                  </p>
                  <p className="tabular mt-0.5 text-xs text-muted">
                    {r.days} {pluralUk(r.days, 'день', 'дні', 'днів')} × {formatCents(r.perDayCents, currency)}
                    {r.comment && ` · ${r.comment}`}
                  </p>
                </div>
                <span className="tabular shrink-0 text-right text-sm font-semibold">{formatCents(r.totalCents, currency)}</span>
                <Button variant="ghost" size="icon" onClick={() => setSickToDelete(r)} aria-label="Видалити лікарняний" className="hover:text-danger">
                  <Trash2 className="size-4" />
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {days.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Clock className="size-5" />}
            title={entries.length ? 'Нічого не знайдено' : 'Записів ще немає'}
            text={entries.length ? `Немає записів${month && !from && !to ? ` за період ${formatPeriod(month.split('|')[0], month.split('|')[1])}` : ''} з такими фільтрами.` : 'Додайте перші відпрацьовані години.'}
            action={entries.length ? <Button variant="secondary" onClick={reset}>Скинути фільтри</Button> : <Button onClick={() => openEntry()} icon={<Plus className="size-4" />}>Додати години</Button>}
          />
        </Card>
      ) : (
        <div className="grid gap-3">
          {days.slice(0, limit).map((d) => (
            <Card key={d.date} className="overflow-hidden">
              <div className="flex items-center justify-between gap-3 border-b border-line bg-surface-2/40 px-4 py-2.5 sm:px-5">
                <div className="flex items-baseline gap-2">
                  <span className="text-sm font-semibold">{formatDate(d.date)}</span>
                  <span className="text-xs text-faint uppercase">{weekdayShort(d.date)}</span>
                  {d.date === today && <Badge tone="accent">сьогодні</Badge>}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted">Разом за день</span>
                  <span className="tabular text-sm font-semibold">{formatHoursH(d.totalH)}</span>
                  <button onClick={() => openEntry(null, { work_date: d.date })} className="ml-1 rounded-md p-1 text-muted hover:bg-surface-3 hover:text-fg" aria-label={`Додати запис на ${formatDate(d.date)}`}>
                    <Plus className="size-4" />
                  </button>
                </div>
              </div>
              <ul className="divide-y divide-line">
                {d.entries.map((e) => {
                  const o = objName.get(e.work_object_id)
                  return (
                    <li key={e.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-2 truncate text-sm font-medium">
                          <span className="truncate">{o?.name ?? '—'}</span>
                          {o?.status === 'archived' && <Badge>архів</Badge>}
                        </p>
                        {e.comment && <p className="mt-0.5 line-clamp-2 text-xs break-words text-muted">{e.comment}</p>}
                      </div>
                      <span className="tabular w-20 shrink-0 text-right text-sm font-semibold">{formatHoursH(toScaled(e.hours))}</span>
                      <div className="flex shrink-0">
                        <Button variant="ghost" size="icon" onClick={() => openEntry(e)} aria-label="Редагувати запис">
                          <Pencil className="size-4" />
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => setToDelete(e)} aria-label="Видалити запис" className="hover:text-danger">
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </Card>
          ))}
          {days.length > limit && (
            <Button variant="secondary" onClick={() => setLimit((l) => l + PAGE_DAYS)} className="mx-auto mt-2">
              Показати ще ({days.length - limit} {pluralUk(days.length - limit, 'день', 'дні', 'днів')})
            </Button>
          )}
        </div>
      )}

      <ImportHoursModal open={importing} onClose={() => setImporting(false)} />
      <SickLeaveModal open={sickOpen} onClose={() => setSickOpen(false)} />
      <ConfirmDialog
        open={!!sickToDelete}
        title="Видалити лікарняний?"
        message={
          sickToDelete && (
            <>
              {sickToDelete.from === sickToDelete.to ? formatDate(sickToDelete.from) : `${formatDate(sickToDelete.from)} – ${formatDate(sickToDelete.to)}`} · {sickToDelete.days}{' '}
              {pluralUk(sickToDelete.days, 'день', 'дні', 'днів')} · {formatCents(sickToDelete.totalCents, currency)}. Розрахунок періоду буде оновлено.
            </>
          )
        }
        confirmLabel="Видалити"
        onClose={() => setSickToDelete(null)}
        onConfirm={async () => {
          if (!sickToDelete) return
          try {
            await removeSickDays(sickToDelete.ids)
            toast.success('Лікарняний видалено')
            setSickToDelete(null)
          } catch (e) {
            toast.error((e as Error).message)
          }
        }}
      />
      <ConfirmDialog
        open={!!toDelete}
        title="Видалити запис?"
        message={
          toDelete && (
            <>
              {formatDate(toDelete.work_date)} · {objName.get(toDelete.work_object_id)?.name} · {formatHoursH(toScaled(toDelete.hours))}. Розрахунок періоду буде оновлено. Цю дію не можна скасувати.
            </>
          )
        }
        confirmLabel="Видалити"
        onClose={() => setToDelete(null)}
        onConfirm={async () => {
          if (!toDelete) return
          try {
            await removeEntry(toDelete.id)
            toast.success('Запис видалено')
            setToDelete(null)
          } catch (e) {
            toast.error((e as Error).message)
          }
        }}
      />
    </div>
  )
}

function Summary({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-line bg-surface px-3 py-2.5 sm:px-4">
      <p className="text-[11px] font-medium tracking-wide text-faint uppercase">{label}</p>
      <p className="tabular mt-0.5 truncate text-[15px] font-semibold sm:text-base">{value}</p>
    </div>
  )
}
