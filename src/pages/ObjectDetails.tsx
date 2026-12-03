import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Archive, ArchiveRestore, ArrowLeft, Download, MapPin, Pencil, Plus } from 'lucide-react'
import { useData } from '../context/DataContext'
import { useToast } from '../context/ToastContext'
import { useQuickAdd } from '../components/layout/QuickAdd'
import { PageState } from '../components/PageState'
import { Card, CardHeader } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { Badge } from '../components/ui/Badge'
import { StatCard } from '../components/ui/StatCard'
import { EmptyState } from '../components/ui/Feedback'
import { HoursChart } from '../components/charts/Charts'
import { ObjectFormModal } from '../components/forms/ObjectFormModal'
import { monthlyStats, totalsFor } from '../lib/stats'
import { formatCents, formatDate, formatHoursH, formatMonthKey, formatMonthShort } from '../lib/format'
import { toScaled } from '../lib/money'
import { downloadCsv } from '../lib/csv'
import { entriesCsv } from '../lib/exports'

export default function ObjectDetails() {
  return (
    <PageState>
      <ObjectDetailsContent />
    </PageState>
  )
}

function ObjectDetailsContent() {
  const { id } = useParams()
  const { objects, entries, rateSource, currency, editObject } = useData()
  const { openEntry } = useQuickAdd()
  const toast = useToast()
  const [editOpen, setEditOpen] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const obj = objects.find((o) => o.id === id)
  const list = useMemo(() => entries.filter((e) => e.work_object_id === id), [entries, id])
  const months = useMemo(() => monthlyStats(list, rateSource), [list, rateSource])
  const totals = useMemo(() => totalsFor(list, rateSource), [list, rateSource])

  if (!obj) {
    return (
      <Card>
        <EmptyState title="Об'єкт не знайдено" text="Можливо, посилання застаріло." action={<Link to="/objects"><Button variant="secondary">До списку об'єктів</Button></Link>} />
      </Card>
    )
  }

  const toggle = async () => {
    try {
      await editObject(obj.id, { status: obj.status === 'active' ? 'archived' : 'active' })
      toast.success(obj.status === 'active' ? "Об'єкт перенесено в архів" : "Об'єкт відновлено")
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  return (
    <div className="animate-fade-in">
      <Link to="/objects" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted hover:text-fg">
        <ArrowLeft className="size-4" /> Об'єкти
      </Link>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="truncate text-2xl font-semibold tracking-tight">{obj.name}</h1>
            <Badge tone={obj.status === 'active' ? 'success' : 'neutral'} dot>
              {obj.status === 'active' ? 'Активний' : 'Архів'}
            </Badge>
          </div>
          {obj.address && (
            <p className="mt-1 flex items-center gap-1 text-sm text-muted">
              <MapPin className="size-3.5" /> {obj.address}
            </p>
          )}
          {obj.description && <p className="mt-2 max-w-2xl text-sm whitespace-pre-line text-muted">{obj.description}</p>}
          <p className="mt-2 text-xs text-faint">Створено {formatDate(obj.created_at.slice(0, 10))}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" icon={<Pencil className="size-4" />} onClick={() => setEditOpen(true)}>
            Редагувати
          </Button>
          <Button variant="secondary" icon={obj.status === 'active' ? <Archive className="size-4" /> : <ArchiveRestore className="size-4" />} onClick={toggle}>
            {obj.status === 'active' ? 'Архівувати' : 'Відновити'}
          </Button>
          {obj.status === 'active' && (
            <Button icon={<Plus className="size-4" />} onClick={() => openEntry(null, { work_object_id: obj.id })}>
              Години
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Всього годин" value={formatHoursH(totals.hoursH)} tone="accent" />
        <StatCard label="Записів" value={list.length} />
        <StatCard label="Брутто" value={formatCents(totals.grossCents, currency)} />
        <StatCard label="Нетто" value={formatCents(totals.netCents, currency)} tone="success" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-5">
        <Card className="min-w-0 lg:col-span-3">
          <CardHeader title="Години за місяцями" />
          <div className="p-3 sm:p-5">
            {months.length ? <HoursChart data={months.map((m) => ({ label: formatMonthShort(m.month), hours: m.hoursH / 100 }))} height={220} /> : <p className="py-10 text-center text-sm text-muted">Ще немає годин</p>}
          </div>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader title="По місяцях" />
          <table className="tabular mt-3 w-full text-sm">
            <tbody className="divide-y divide-line">
              {[...months].reverse().map((m) => (
                <tr key={m.month}>
                  <td className="px-5 py-2.5 text-muted">{formatMonthKey(m.month)}</td>
                  <td className="px-5 py-2.5 text-right font-medium">{formatHoursH(m.hoursH)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-line-strong">
                <td className="px-5 py-3 font-semibold">Всього</td>
                <td className="px-5 py-3 text-right font-semibold">{formatHoursH(totals.hoursH)}</td>
              </tr>
            </tfoot>
          </table>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader
          title="Усі записи"
          subtitle={`${list.length} записів`}
          action={
            <Button variant="secondary" size="sm" disabled={!list.length} icon={<Download className="size-3.5" />} onClick={() => downloadCsv(`obiekt_${obj.name.replace(/[^\p{L}\d]+/gu, '-')}.csv`, entriesCsv(list, objects))}>
              CSV
            </Button>
          }
        />
        {list.length ? (
          <>
            <ul className="mt-3 divide-y divide-line">
              {(showAll ? list : list.slice(0, 30)).map((e) => (
                <li key={e.id}>
                  <button onClick={() => openEntry(e)} className="flex w-full items-center gap-4 px-5 py-3 text-left hover:bg-surface-2/50">
                    <span className="w-24 shrink-0 text-sm">{formatDate(e.work_date)}</span>
                    <span className="min-w-0 flex-1 truncate text-sm text-muted">{e.comment}</span>
                    <span className="tabular text-sm font-semibold">{formatHoursH(toScaled(e.hours))}</span>
                  </button>
                </li>
              ))}
            </ul>
            {!showAll && list.length > 30 && (
              <div className="p-4 text-center">
                <Button variant="secondary" size="sm" onClick={() => setShowAll(true)}>
                  Показати всі ({list.length})
                </Button>
              </div>
            )}
          </>
        ) : (
          <p className="px-5 py-8 text-center text-sm text-muted">Записів ще немає</p>
        )}
      </Card>
      <ObjectFormModal open={editOpen} object={obj} onClose={() => setEditOpen(false)} />
    </div>
  )
}
