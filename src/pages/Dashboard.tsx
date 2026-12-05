import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Building2, CalendarClock, CalendarDays, Clock, Coins, Landmark, Plus, Receipt, Settings2, Wallet } from 'lucide-react'
import { TaxBreakdown, TaxStatusBadge } from '../components/tax/TaxBreakdown'
import { periodView, viewManual } from '../lib/tax/view'
import { useData } from '../context/DataContext'
import { useAuth } from '../context/AuthContext'
import { useQuickAdd } from '../components/layout/QuickAdd'
import { PageState } from '../components/PageState'
import { PageHeader } from '../components/ui/PageHeader'
import { StatCard } from '../components/ui/StatCard'
import { Card, CardHeader } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { EmptyState } from '../components/ui/Feedback'
import { StatusBadge } from '../components/StatusBadge'
import { DistributionBars, EarningsChart, HoursChart } from '../components/charts/Charts'
import { currentPeriod, nextPayment, payoutCents, remainingCents } from '../lib/selectors'
import { fillMonths, monthlyStats, objectStats, totalsFor } from '../lib/stats'
import { formatCents, formatDate, formatHoursH, formatMoney, formatMonthShort, formatPeriod, pluralUk, weekdayShort } from '../lib/format'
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
  const { entries, objects, periods, rule, today, rateSource, currency, profile } = useData()
  const { user } = useAuth()
  const { openEntry } = useQuickAdd()

  const cur = useMemo(() => currentPeriod(today, rule, periods), [today, rule, periods])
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
            Поточний період: <span className="text-fg">{formatPeriod(cur.start, cur.end)}</span>
            <span className="text-faint"> · {daysLeft > 0 ? `ще ${daysLeft} ${pluralUk(daysLeft, 'день', 'дні', 'днів')}` : 'останній день'}</span>
          </>
        }
        actions={
          <Button size="lg" onClick={() => openEntry()} icon={<Plus className="size-[18px]" />} className="w-full sm:w-auto">
            Додати години
          </Button>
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

      <section aria-label="Показники поточного періоду" className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <StatCard
          label="Години"
          value={formatHoursH(money.hoursH + blackH)}
          hint={blackH ? `з них чорних ${formatHoursH(blackH)}` : 'у поточному періоді'}
          icon={<Clock />}
          tone="info"
        />
        <StatCard label="Брутто" value={formatCents(money.grossCents, currency)} hint="розрахунково" icon={<Coins />} tone="accent" />
        <StatCard label="Податки і внески" value={formatCents(money.taxCents, currency)} hint={taxHint} icon={<Landmark />} tone="warning" />
        <StatCard
          label="Нетто"
          value={formatCents(cur.stored ? payoutCents(cur.stored) : money.netCents, currency)}
          hint={cur.stored && toScaled(cur.stored.black_total ?? 0) > 0 ? `на руки, з чорними ${formatMoney(cur.stored.black_total ?? 0, currency)}` : 'на руки'}
          icon={<Wallet />}
          tone="success"
        />
        <StatCard label="Робочі дні" value={workDays} hint="у поточному періоді" icon={<CalendarDays />} tone="info" />
        <StatCard label="Об'єкти" value={activeObjects} hint={`активних · всього ${objects.length}`} icon={<Building2 />} />
      </section>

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
            title="Податки поточного періоду"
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
          </div>
        </Card>
        <Card>
          <CardHeader title="Розподіл за об'єктами" subtitle={periodEntries.length ? 'Поточний період' : 'Весь час'} />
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
