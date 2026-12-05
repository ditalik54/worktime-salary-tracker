import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Archive, ArchiveRestore, Building2, Download, MapPin, Pencil, Plus, Search, Trash2, X } from 'lucide-react'
import { Input, Select } from '../components/ui/Field'
import { normName } from '../lib/importHours'
import { DeleteObjectModal } from '../components/forms/DeleteObjectModal'
import { useData } from '../context/DataContext'
import { useToast } from '../context/ToastContext'
import { PageState } from '../components/PageState'
import { PageHeader } from '../components/ui/PageHeader'
import { Card } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { Segmented } from '../components/ui/Segmented'
import { EmptyState } from '../components/ui/Feedback'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { Badge } from '../components/ui/Badge'
import { ObjectFormModal } from '../components/forms/ObjectFormModal'
import { formatDate, formatHoursH } from '../lib/format'
import { monthKey } from '../lib/dates'
import { toScaled } from '../lib/money'
import { downloadCsv } from '../lib/csv'
import { objectStatsCsv } from '../lib/exports'
import type { WorkObject } from '../types/db'

export default function Objects() {
  return (
    <PageState>
      <ObjectsContent />
    </PageState>
  )
}

function ObjectsContent() {
  const { objects, entries, today, editObject, rateSource } = useData()
  const toast = useToast()
  const [tab, setTab] = useState<'active' | 'archived'>('active')
  const [deleting, setDeleting] = useState<WorkObject | null>(null)
  const [editing, setEditing] = useState<WorkObject | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [archiving, setArchiving] = useState<WorkObject | null>(null)

  const stats = useMemo(() => {
    const m = monthKey(today)
    const map = new Map<string, { total: number; month: number; count: number; last: string | null }>()
    for (const e of entries) {
      const s = map.get(e.work_object_id) ?? { total: 0, month: 0, count: 0, last: null }
      const h = toScaled(e.hours)
      s.total += h
      s.count += 1
      if (monthKey(e.work_date) === m) s.month += h
      if (!s.last || e.work_date > s.last) s.last = e.work_date
      map.set(e.work_object_id, s)
    }
    return map
  }, [entries, today])

  const [query, setQuery] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [sort, setSort] = useState<'new' | 'old' | 'name' | 'hours'>('new')
  const filtering = Boolean(query || from || to)
  const list = useMemo(() => {
    const q = normName(query)
    return objects
      .filter((o) => o.status === tab)
      .filter((o) => !q || normName(`${o.name} ${o.address ?? ''}`).includes(q))
      .filter((o) => (!from || o.created_at.slice(0, 10) >= from) && (!to || o.created_at.slice(0, 10) <= to))
      .sort((a, b) =>
        sort === 'name'
          ? a.name.localeCompare(b.name, 'uk', { numeric: true })
          : sort === 'hours'
            ? (stats.get(b.id)?.total ?? 0) - (stats.get(a.id)?.total ?? 0)
            : sort === 'old'
              ? a.created_at.localeCompare(b.created_at)
              : b.created_at.localeCompare(a.created_at),
      )
  }, [objects, tab, query, from, to, sort, stats])
  const counts = { active: objects.filter((o) => o.status === 'active').length, archived: objects.filter((o) => o.status === 'archived').length }

  const toggleArchive = async (o: WorkObject) => {
    const next = o.status === 'active' ? 'archived' : 'active'
    try {
      await editObject(o.id, { status: next })
      toast.success(next === 'archived' ? "Об'єкт перенесено в архів" : "Об'єкт відновлено")
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Об'єкти"
        subtitle="Місця роботи. Архівні об'єкти зберігають усю історію годин."
        actions={
          <>
            <Button variant="secondary" icon={<Download className="size-4" />} disabled={!entries.length} onClick={() => downloadCsv('obiekty-statystyka.csv', objectStatsCsv(entries, objects, rateSource))}>
              CSV
            </Button>
            <Button icon={<Plus className="size-4" />} onClick={() => { setEditing(null); setFormOpen(true) }}>
              Новий об'єкт
            </Button>
          </>
        }
      />
      <Segmented<'active' | 'archived'>
        className="mb-4"
        ariaLabel="Статус об'єктів"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'active', label: `Активні · ${counts.active}` },
          { value: 'archived', label: `Архів · ${counts.archived}` },
        ]}
      />
      <Card className="mb-4 p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr_auto] lg:items-end">
          <div className="relative sm:col-span-2 lg:col-span-1">
            <Input label="Пошук" placeholder="Назва або адреса" value={query} onChange={(e) => setQuery(e.target.value)} className="pl-9" />
            <Search className="pointer-events-none absolute bottom-3 left-3 size-4 text-faint" />
          </div>
          <Input label="Створено від" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          <Input label="Створено до" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          <Select label="Сортування" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
            <option value="new">Спочатку нові</option>
            <option value="old">Спочатку старі</option>
            <option value="name">За назвою</option>
            <option value="hours">Найбільше годин</option>
          </Select>
          <Button variant="ghost" icon={<X className="size-4" />} disabled={!filtering} onClick={() => { setQuery(''); setFrom(''); setTo('') }} className="self-end">
            Скинути
          </Button>
        </div>
      </Card>

      {list.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Building2 className="size-5" />}
            title={filtering ? 'Нічого не знайдено' : tab === 'active' ? "Немає активних об'єктів" : 'Архів порожній'}
            text={filtering ? 'Змініть пошук або дати створення.' : tab === 'active' ? "Створіть об'єкт, щоб записувати на нього години." : "Сюди потрапляють об'єкти, на яких роботу завершено."}
            action={!filtering && tab === 'active' && <Button icon={<Plus className="size-4" />} onClick={() => { setEditing(null); setFormOpen(true) }}>Новий об'єкт</Button>}
          />
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((o) => {
            const s = stats.get(o.id)
            return (
              <Card key={o.id} className="group flex flex-col p-5 transition-colors hover:border-line-strong">
                <div className="flex items-start justify-between gap-3">
                  <Link to={`/objects/${o.id}`} className="min-w-0 flex-1">
                    <h3 className="truncate text-[15px] font-semibold group-hover:text-accent">{o.name}</h3>
                    {o.address && (
                      <p className="mt-1 flex items-center gap-1 truncate text-xs text-muted">
                        <MapPin className="size-3 shrink-0" />
                        {o.address}
                      </p>
                    )}
                  </Link>
                  {o.status === 'archived' && <Badge>архів</Badge>}
                </div>
                <dl className="tabular mt-4 grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-surface-2 px-3 py-2">
                    <dt className="text-[11px] text-faint">Цього місяця</dt>
                    <dd className="text-sm font-semibold">{formatHoursH(s?.month ?? 0)}</dd>
                  </div>
                  <div className="rounded-xl bg-surface-2 px-3 py-2">
                    <dt className="text-[11px] text-faint">Всього</dt>
                    <dd className="text-sm font-semibold">{formatHoursH(s?.total ?? 0)}</dd>
                  </div>
                </dl>
                <div className="mt-4 flex items-center justify-between gap-2 border-t border-line pt-3">
                  <p className="text-xs text-faint">Створено {formatDate(o.created_at.slice(0, 10))}</p>
                  <div className="flex">
                    <Button variant="ghost" size="icon" aria-label="Редагувати" onClick={() => { setEditing(o); setFormOpen(true) }}>
                      <Pencil className="size-4" />
                    </Button>
                    <Button variant="ghost" size="icon" aria-label={`Видалити ${o.name}`} title="Видалити" className="hover:text-danger" onClick={() => setDeleting(o)}>
                      <Trash2 className="size-4" />
                    </Button>
                    {o.status === 'active' ? (
                      <Button variant="ghost" size="icon" aria-label="Архівувати" title="Архівувати" onClick={() => setArchiving(o)}>
                        <Archive className="size-4" />
                      </Button>
                    ) : (
                      <Button variant="ghost" size="icon" aria-label="Відновити" title="Відновити" onClick={() => toggleArchive(o)}>
                        <ArchiveRestore className="size-4" />
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            )
          })}
        </div>
      )}

      <ObjectFormModal open={formOpen} object={editing} onClose={() => setFormOpen(false)} />
      <DeleteObjectModal object={deleting} onClose={() => setDeleting(null)} />
      <ConfirmDialog
        open={!!archiving}
        title="Архівувати об'єкт?"
        tone="primary"
        confirmLabel="Архівувати"
        message={`«${archiving?.name}» зникне зі списку для нових записів. Усі години й статистика збережуться, об'єкт можна відновити будь-коли.`}
        onClose={() => setArchiving(null)}
        onConfirm={async () => {
          if (archiving) await toggleArchive(archiving)
          setArchiving(null)
        }}
      />
    </div>
  )
}
