import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ImageUp, ArrowRight, Building2, CalendarClock, CalendarDays, Clock, Coins, Landmark, Plus, Receipt, Settings2, Wallet } from 'lucide-react'
import { TaxBreakdown, TaxStatusBadge } from '../components/tax/TaxBreakdown'
import { periodView, viewManual } from '../lib/tax/view'
import { useData } from '../context/DataContext'
import { useAuth } from '../context/AuthContext'
import { useQuickAdd } from '../components/layout/QuickAdd'
import { PageState } from '../components/PageState'
import { PageHeader } from '../components/ui/PageHeader'
import { ImportHoursModal } from '../components/forms/ImportHoursModal'
import { Modal } from '../components/ui/Modal'
import { PeriodSummary } from '../components/period/PeriodSummary'
import { StatCard } from '../components/ui/StatCard'
import { Card, CardHeader } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/Feedback'
import { StatusBadge } from '../components/StatusBadge'
import { DistributionBars, EarningsChart, HoursChart } from '../components/charts/Charts'
import { currentPeriod, nextPayment, payoutCents, remainingCents } from '../lib/selectors'
import { holidayBalances } from '../lib/holiday'
import { fillMonths, monthlyStats, objectStats, totalsFor } from '../lib/stats'
import { formatCents, formatDate, formatHours, formatHoursH, formatMoney, formatMonthShort, formatPeriod, pluralUk, weekdayShort } from '../lib/format'
import { diffDays, monthKey, shiftMonth } from '../lib/dates'
import { toScaled } from '../lib/money'

export default function Dashboard() {
  return (
    <PageState>
      <DashboardContent />
    </PageState>
  )
}

function DashboardContent() {
  const { entries, objects, periods, withdrawals, rule, today, rateSource, currency, profile } = useData()
  const { user } = useAuth()
  const { openEntry } = useQuickAdd()

  const now = useMemo(() => currentPeriod(today, rule, periods), [today, rule, periods])
  // '' = the current period; otherwise the start date of a stored period
  const [picked, setPicked] = useState('')
  const [importing, setImporting] = useState(false)
  const [blackOpen, setBlackOpen] = useState(false)
  const pickedStored = picked ? periods.find((p) => p.period_start === picked) : undefined
  const cur = useMemo(
    () =>
      pickedStored
        ? { start: pickedStored.period_start, end: pickedStored.period_end, paymentDate: pickedStored.payment_date ?? now.paymentDate, stored: pickedStored }
        : now,
    [pickedStored, now],
  )
  const isNow = cur.start === now.start
  const periodOptions = useMemo(() => {
    const list = periods.map((p) => ({ start: p.period_start, end: p.period_end }))
    if (!list.some((p) => p.start === now.start)) list.push({ start: now.start, end: now.end })
    return list.sort((a, b) => (a.start < b.start ? 1 : -1))
  }, [periods, now])
  const seFundB = useMemo(
    () => holidayBalances(periods, withdrawals).find((b) => b.country === 'SE' && b.currency === (cur.stored?.currency ?? currency)),
    [periods, withdrawals, cur, currency],
  )
  const seFund = seFundB?.remainingCents ?? 0
  const inPeriod = isNow ? 'у поточному періоді' : 'у вибраному періоді'
  const periodEntries = useMemo(() => entries.filter((e) => e.work_date >= cur.start && e.work_date <= cur.end), [entries, cur])
  const live = useMemo(() => totalsFor(periodEntries, rateSource), [periodEntries, rateSource])
  // Prefer the database-calculated values for the stored period (same formula, authoritative)
  const money = cur.stored
    ? { hoursH: toScaled(cur.stored.total_hours), grossCents: toScaled(cur.stored.gross_salary), taxCents: toScaled(cur.stored.tax_amount), netCents: toScaled(cur.stored.net_salary) }
    : live
  const blackH = cur.stored ? toScaled(cur.stored.black_hours ?? 0) : 0
  const view = cur.stored ? periodView(cur.stored) : viewManual(live.grossCents, live.taxCents, 'manual')
  const taxHint =
    view.status === 'manual'
      ? 'ручна оцінка'
      : view.status === 'unsupported'
        ? 'не підтримується, ручна оцінка'
        : view.status === 'stale'
          ? 'перераховується'
          : 'розбивка нижче'
  const workDays = new Set(periodEntries.map((e) => e.work_date)).size
  const activeObjects = objects.filter((o) => o.status === 'active').length
  const next = useMemo(() => nextPayment(today, periods), [today, periods])

  const last12 = useMemo(() => {
    const { year, month } = { year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) }
    const from = shiftMonth(year, month, -11)
    const fromKey = `${from.year}-${String(from.month).padStart(2, '0')}`
    const rows = monthlyStats(entries.filter((e) => monthKey(e.work_date) >= fromKey), rateSource)
    return fillMonths(rows, (m) => ({ month: m, hoursH: 0, grossCents: 0, taxCents: 0, netCents: 0, days: 0 }), fromKey, monthKey(today))
  }, [entries, rateSource, today])

  const byObject = useMemo(() => objectStats(periodEntries.length ? periodEntries : entries, objects, rateSource).slice(0, 6), [periodEntries, entries, objects, rateSource])
  const recent = entries.slice(0, 8)
  const objName = (id: string) => objects.find((o) => o.id === id)?.name ?? '—'
  const firstName = profile?.full_name?.split(' ')[0]
  const daysLeft = diffDays(cur.end, today)

  return (
    <div className="animate-fade-in">
      <PageHeader
        title={firstName ? `Вітаю, ${firstName}` : 'Панель'}
        subtitle={
          <>
            <label className="inline-flex flex-wrap items-center gap-2">
              <span>{isNow ? 'Поточний період:' : 'Період:'}</span>
              <select
                aria-label="Період на панелі"
                value={isNow ? '' : cur.start}
                onChange={(e) => setPicked(e.target.value === now.start ? '' : e.target.value)}
                className="rounded-md border border-line bg-surface-2 px-2 py-1 text-sm text-fg focus:border-accent focus:outline-none"
              >
                {periodOptions.map((p) => (
                  <option key={p.start} value={p.start === now.start ? '' : p.start}>
                    {formatPeriod(p.start, p.end)}
                    {p.start === now.start ? ' · поточний' : ''}
                  </option>
                ))}
              </select>
            </label>
            {isNow && <span className="text-faint"> · {daysLeft > 0 ? `ще ${daysLeft} ${pluralUk(daysLeft, 'день', 'дні', 'днів')}` : 'останній день'}</span>}
          </>
        }
        actions={
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
            <Button size="lg" variant="secondary" onClick={() => setImporting(true)} icon={<ImageUp className="size-[18px]" />} className="w-full sm:w-auto">
              Зі скріншота
            </Button>
            <Button size="lg" onClick={() => openEntry()} icon={<Plus className="size-[18px]" />} className="w-full sm:w-auto">
            Додати години
            </Button>
          </div>
        }
      />

      {!entries.length && (
        <Card className="mb-6">
          <EmptyState
            icon={<Clock className="size-5" />}
            title={user?.email ? 'Почніть облік робочого часу' : 'Ласкаво просимо'}
            text={
              <>
                Додайте об'єкт і перший запис годин. Ставку й податок можна вказати в{' '}
                <Link to="/settings" className="text-accent hover:underline">
                  налаштуваннях
                </Link>
                .
              </>
            }
            action={<Button onClick={() => openEntry()} icon={<Plus className="size-4" />}>Додати години</Button>}
          />
        </Card>
      )}

      <section aria-label="Показники періоду" className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <StatCard
          label="Години"
          value={formatHoursH(money.hoursH)}
          hint={blackH ? `з них додаткових ${formatHoursH(blackH)}` : inPeriod}
          icon={<Clock />}
          tone="info"
        />
        <StatCard label="Брутто" value={formatCents(money.grossCents, currency)} hint="розрахунково" icon={<Coins />} tone="accent" />
        <StatCard label="Податки і внески" value={formatCents(money.taxCents, currency)} hint={taxHint} icon={<Landmark />} tone="warning" />
        <StatCard
          label={cur.stored && toScaled(cur.stored.black_total ?? 0) > 0 ? "Разом за період" : "Нетто"}
          value={formatCents(cur.stored ? payoutCents(cur.stored) : money.netCents, currency)}
          hint={cur.stored && toScaled(cur.stored.black_total ?? 0) > 0 ? "зарплата на руки + додаткові, без фонду відпускних" : "на руки"}
          icon={<Wallet />}
          tone="success"
        />
        <StatCard label="Робочі дні" value={workDays} hint={inPeriod} icon={<CalendarDays />} tone="info" />
        <StatCard label="Об'єкти" value={activeObjects} hint={`активних · всього ${objects.length}`} icon={<Building2 />} />
      </section>

      {cur.stored?.work_country === 'SE' && (
        <section aria-label="Швеція: зарплата, додаткові години, фонд відпускних" className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3 [&>*]:min-w-0">
          <StatCard
            label="Зарплата на руки"
            value={formatMoney(cur.stored.net_salary, cur.stored.currency)}
            hint="офіційна, після утримань, без відпускних"
            icon={<Wallet />}
            tone="success"
          />
          <StatCard
            label="Додаткові години до виплати"
            value={formatMoney(cur.stored.black_total ?? 0, cur.stored.currency)}
            hint={`з відпускними 13% одразу: ${formatMoney(cur.stored.black_holiday_pay ?? 0, cur.stored.currency)}`}
            icon={<Clock />}
            tone="warning"
          />
          <StatCard
            label="Фонд відпускних"
            value={formatCents(seFund, cur.stored.currency)}
            hint={`залишок · взято ${formatCents(seFundB?.takenCents ?? 0, cur.stored.currency)} · період +${formatMoney(cur.stored.holiday_pay ?? 0, cur.stored.currency)}`}
            icon={<Landmark />}
            tone="accent"
          />
        </section>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="">
          <CardHeader
            title="Наступна виплата"
            action={
              <Link to="/payments" className="text-[13px] text-muted hover:text-fg" aria-label="Історія виплат">
                <Receipt className="size-4" />
              </Link>
            }
          />
          {next ? (
            <div className="p-5 pt-4">
              <div className="flex items-center gap-3">
                <div className="grid size-10 place-items-center rounded-md border border-line text-gold">
                  <CalendarClock className="size-[18px]" />
                </div>
                <div>
                  <p className="text-lg font-semibold tracking-tight">{formatDate(next.period.payment_date)}</p>
                  <p className="text-xs text-muted">
                    за {formatPeriod(next.period.period_start, next.period.period_end)}
                  </p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <StatusBadge status={next.period.status} />
                {next.overdue && <span className="text-xs text-warning">Дата виплати минула</span>}
              </div>
              <dl className="tabular mt-4 grid gap-2.5 text-sm">
                <Row label="Очікувана сума" value={formatCents(payoutCents(next.period), currency)} strong />
                <Row label="Вже виплачено" value={formatMoney(next.period.paid_amount, currency)} />
                <Row label="Залишок" value={formatCents(remainingCents(next.period), currency)} tone="accent" />
              </dl>
              {payoutCents(next.period) > 0 && (
                <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                  <div className="h-full rounded-full bg-success" style={{ width: `${Math.min(100, (toScaled(next.period.paid_amount) / payoutCents(next.period)) * 100)}%` }} />
                </div>
              )}
            </div>
          ) : (
            <EmptyState title="Немає очікуваних виплат" text={`Наступна дата: ${formatDate(cur.paymentDate)}`} className="py-10" />
          )}
        </Card>

        <Card>
          <CardHeader
            title={isNow ? 'Податки поточного періоду' : 'Податки періоду'}
            subtitle={formatPeriod(cur.start, cur.end)}
            action={
              <Link to="/settings" className="text-muted hover:text-fg" aria-label="Податкові налаштування" title="Податкові налаштування">
                <Settings2 className="size-4" />
              </Link>
            }
          />
          <div className="p-5 pt-4">
            <div className="mb-3">
              <TaxStatusBadge status={view.status} />
            </div>
            <TaxBreakdown view={view} currency={cur.stored?.currency ?? currency} />
            {cur.stored && (
              <Button variant="secondary" className="mt-3 w-full" onClick={() => setBlackOpen(true)}>
                {toScaled(cur.stored.black_hours ?? 0) > 0 ? `Додаткові години: ${formatHours(cur.stored.black_hours ?? 0)}` : 'Вписати додаткові години'}
              </Button>
            )}
          </div>
        </Card>
        <Card>
          <CardHeader title="Розподіл за об'єктами" subtitle={periodEntries.length ? (isNow ? 'Поточний період' : formatPeriod(cur.start, cur.end)) : 'Весь час'} />
          <div className="p-5 pt-4">
            {byObject.length ? (
              <DistributionBars rows={byObject.map((o) => ({ key: o.objectId, name: o.name, value: o.hoursH, display: formatHoursH(o.hoursH), muted: o.status === 'archived' }))} />
            ) : (
              <p className="py-6 text-center text-sm text-muted">Ще немає даних</p>
            )}
          </div>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card className="min-w-0">
          <CardHeader title="Години за місяцями" subtitle="Останні 12 місяців" />
          <div className="p-3 pt-4 sm:p-5 sm:pt-4">
            <HoursChart data={last12.map((m) => ({ label: formatMonthShort(m.month), hours: m.hoursH / 100 }))} />
          </div>
        </Card>
        <Card className="min-w-0">
          <CardHeader title="Заробіток за місяцями" subtitle="Розрахунково, за ставкою кожного періоду" />
          <div className="p-3 pt-2 sm:p-5 sm:pt-2">
            <EarningsChart currency={currency} data={last12.map((m) => ({ label: formatMonthShort(m.month), gross: m.grossCents / 100, net: m.netCents / 100 }))} />
          </div>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader
          title="Останні записи"
          action={
            <Link to="/time" className="inline-flex items-center gap-1 text-[13px] text-muted hover:text-fg">
              Усі записи <ArrowRight className="size-3.5" />
            </Link>
          }
        />
        {recent.length ? (
          <ul className="mt-3 divide-y divide-line">
            {recent.map((e) => (
              <li key={e.id}>
                <button onClick={() => openEntry(e)} className="flex w-full items-center gap-4 px-5 py-3 text-left transition-colors hover:bg-surface-2/50">
                  <div className="w-12 shrink-0 text-center">
                    <p className="text-[15px] leading-none font-semibold">{e.work_date.slice(8)}</p>
                    <p className="mt-1 text-[11px] text-faint uppercase">{weekdayShort(e.work_date)}</p>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{objName(e.work_object_id)}</p>
                    <p className="truncate text-xs text-muted">{e.comment || formatDate(e.work_date)}</p>
                  </div>
                  <span className="tabular text-sm font-semibold">{formatHoursH(toScaled(e.hours))}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-5 py-8 text-center text-sm text-muted">Записів ще немає</p>
        )}
      </Card>
      <ImportHoursModal open={importing} onClose={() => setImporting(false)} />
      {cur.stored && (
        <Modal open={blackOpen} onClose={() => setBlackOpen(false)} size="lg" title="Додаткові години" description={`Період ${formatPeriod(cur.start, cur.end)}. Суми перераховуються одразу, поки ви вводите`}>
          <PeriodSummary period={cur.stored} compact />
        </Modal>
      )}
    </div>
  )
}

function Row({ label, value, strong, tone }: { label: string; value: string; strong?: boolean; tone?: 'accent' }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className={`${strong ? 'font-semibold' : ''} ${tone === 'accent' ? 'font-semibold text-accent' : ''}`}>{value}</dd>
    </div>
  )
}
