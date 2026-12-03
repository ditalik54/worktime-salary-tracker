import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Calculator, Download, Lock, LockOpen, Pencil, Settings2 } from 'lucide-react'
import { useData } from '../context/DataContext'
import { useToast } from '../context/ToastContext'
import { PageState } from '../components/PageState'
import { PageHeader } from '../components/ui/PageHeader'
import { Card, CardHeader } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { Input } from '../components/ui/Field'
import { Modal } from '../components/ui/Modal'
import { Badge } from '../components/ui/Badge'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { EmptyState } from '../components/ui/Feedback'
import { currentPeriod } from '../lib/selectors'
import { calculateSalary, toScaled } from '../lib/money'
import { formatCents, formatDate, formatHours, formatMoney, formatPeriod } from '../lib/format'
import { parseHours, parseMoney, parsePercent } from '../lib/validation'
import { downloadCsv } from '../lib/csv'
import { salaryHistoryCsv } from '../lib/exports'
import type { PayPeriod } from '../types/db'

export default function Salary() {
  return (
    <PageState>
      <SalaryContent />
    </PageState>
  )
}

function SalaryContent() {
  const { settings, periods, today, rule, currency, setFinalized } = useData()
  const toast = useToast()
  const [calcHours, setCalcHours] = useState('160')
  const [snapFor, setSnapFor] = useState<PayPeriod | null>(null)
  const [reopen, setReopen] = useState<PayPeriod | null>(null)
  const cur = useMemo(() => currentPeriod(today, rule, periods), [today, rule, periods])

  if (!settings) return null
  const rateCents = toScaled(settings.hourly_rate)
  const taxBp = toScaled(settings.tax_percentage)
  const calcH = parseHours(calcHours)
  const calc = calcH !== null ? calculateSalary({ hoursH: toScaled(calcH), rateCents, taxBp }) : null
  const p = cur.stored

  const toggleFinal = async (period: PayPeriod) => {
    try {
      await setFinalized(period.id, !period.is_finalized)
      toast.success(period.is_finalized ? 'Період відкрито' : 'Період закрито, ставку зафіксовано')
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Зарплата"
        subtitle="Розрахунок за формулою: години × ставка − податок"
        actions={
          <>
            <Button variant="secondary" icon={<Download className="size-4" />} disabled={!periods.length} onClick={() => downloadCsv('istoriia-zarplaty.csv', salaryHistoryCsv(periods))}>
              CSV
            </Button>
            <Link to="/settings">
              <Button variant="secondary" icon={<Settings2 className="size-4" />}>
                Ставка і податок
              </Button>
            </Link>
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Поточний період" subtitle={formatPeriod(cur.start, cur.end)} action={p && <PeriodBadge p={p} />} />
          <div className="grid gap-5 p-5 sm:grid-cols-2">
            <dl className="tabular grid content-start gap-3 text-sm">
              <Line label="Відпрацьовано" value={formatHours(p?.total_hours ?? 0)} />
              <Line label="Ставка" value={`${formatMoney(p?.hourly_rate_snapshot ?? settings.hourly_rate, currency)} / год`} />
              <Line label="Податок" value={`${Number(p?.tax_percentage_snapshot ?? settings.tax_percentage)}%`} />
              <Line label="Дата виплати" value={formatDate(cur.paymentDate)} />
            </dl>
            <div className="tabular rounded-2xl border border-line bg-surface-2 p-4">
              <Line label="Брутто" value={formatMoney(p?.gross_salary ?? 0, currency)} />
              <div className="my-2.5" />
              <Line label="− Податок" value={formatMoney(p?.tax_amount ?? 0, currency)} muted />
              <div className="my-3 border-t border-line-strong" />
              <div className="flex items-baseline justify-between">
                <span className="text-sm text-muted">Нетто</span>
                <span className="text-2xl font-semibold tracking-tight text-success">{formatMoney(p?.net_salary ?? 0, currency)}</span>
              </div>
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader title="Калькулятор" subtitle="За поточною ставкою" action={<Calculator className="size-4 text-muted" />} />
          <div className="p-5">
            <Input label="Години" inputMode="decimal" value={calcHours} onChange={(e) => setCalcHours(e.target.value)} suffix="год" error={calcHours && calcH === null ? 'Введіть число' : undefined} />
            <dl className="tabular mt-4 grid gap-2.5 text-sm">
              <Line label={`× ${formatCents(rateCents, currency)}`} value={calc ? formatCents(calc.grossCents, currency) : '—'} />
              <Line label={`− ${Number(settings.tax_percentage)}% податку`} value={calc ? formatCents(calc.taxCents, currency) : '—'} muted />
              <Line label="Нетто" value={calc ? formatCents(calc.netCents, currency) : '—'} strong />
            </dl>
          </div>
        </Card>
      </div>

      <Card className="mt-6 overflow-hidden">
        <CardHeader
          title="Історія розрахунків"
          subtitle="Кожен закритий період зберігає свою ставку і податок — зміна налаштувань його не змінює"
        />
        {periods.length ? (
          <div className="mt-4 overflow-x-auto">
            <table className="tabular w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-y border-line bg-surface-2/40 text-left text-xs text-muted">
                  <th className="px-5 py-2.5 font-medium">Період</th>
                  <th className="px-3 py-2.5 text-right font-medium">Години</th>
                  <th className="px-3 py-2.5 text-right font-medium">Ставка</th>
                  <th className="px-3 py-2.5 text-right font-medium">Податок</th>
                  <th className="px-3 py-2.5 text-right font-medium">Брутто</th>
                  <th className="px-3 py-2.5 text-right font-medium">Нетто</th>
                  <th className="px-3 py-2.5 font-medium">Стан</th>
                  <th className="px-5 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {periods.map((x) => (
                  <tr key={x.id} className="hover:bg-surface-2/30">
                    <td className="px-5 py-3 whitespace-nowrap">{formatPeriod(x.period_start, x.period_end)}</td>
                    <td className="px-3 py-3 text-right">{formatHours(x.total_hours, false)}</td>
                    <td className="px-3 py-3 text-right">{formatMoney(x.hourly_rate_snapshot, x.currency)}</td>
                    <td className="px-3 py-3 text-right">{Number(x.tax_percentage_snapshot)}%</td>
                    <td className="px-3 py-3 text-right">{formatMoney(x.gross_salary, x.currency)}</td>
                    <td className="px-3 py-3 text-right font-semibold">{formatMoney(x.net_salary, x.currency)}</td>
                    <td className="px-3 py-3">
                      <PeriodBadge p={x} />
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex justify-end">
                        {(x.is_finalized || x.period_end < today) && (
                          <Button variant="ghost" size="icon" title="Змінити ставку цього періоду" aria-label="Змінити ставку цього періоду" onClick={() => setSnapFor(x)}>
                            <Pencil className="size-4" />
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="icon"
                          title={x.is_finalized ? 'Відкрити період' : 'Закрити період'}
                          aria-label={x.is_finalized ? 'Відкрити період' : 'Закрити період'}
                          onClick={() => (x.is_finalized ? setReopen(x) : toggleFinal(x))}
                        >
                          {x.is_finalized ? <LockOpen className="size-4" /> : <Lock className="size-4" />}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="Періодів ще немає" text="Вони з'являться автоматично після першого запису годин." />
        )}
      </Card>

      <SnapshotModal period={snapFor} onClose={() => setSnapFor(null)} />
      <ConfirmDialog
        open={!!reopen}
        tone="primary"
        title="Відкрити закритий період?"
        confirmLabel="Відкрити"
        message="Відкритий період, що ще триває, буде автоматично отримувати поточну ставку з налаштувань. Минулий період закриється знову при наступному завантаженні зі збереженою ставкою."
        onClose={() => setReopen(null)}
        onConfirm={async () => {
          if (reopen) await toggleFinal(reopen)
          setReopen(null)
        }}
      />
    </div>
  )
}

function PeriodBadge({ p }: { p: PayPeriod }) {
  return p.is_finalized ? (
    <Badge tone="neutral">
      <Lock className="size-3" /> Закритий
    </Badge>
  ) : (
    <Badge tone="accent" dot>
      Поточний
    </Badge>
  )
}

function Line({ label, value, strong, muted }: { label: string; value: string; strong?: boolean; muted?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-muted">{label}</dt>
      <dd className={strong ? 'font-semibold' : muted ? 'text-muted' : ''}>{value}</dd>
    </div>
  )
}

function SnapshotModal({ period, onClose }: { period: PayPeriod | null; onClose(): void }) {
  const { correctSnapshot } = useData()
  const toast = useToast()
  const [rate, setRate] = useState('')
  const [tax, setTax] = useState('')
  const [saving, setSaving] = useState(false)
  const [key, setKey] = useState<string | null>(null)
  if (period && key !== period.id) {
    setKey(period.id)
    setRate(String(Number(period.hourly_rate_snapshot)))
    setTax(String(Number(period.tax_percentage_snapshot)))
  }
  const r = parseMoney(rate)
  const t = parsePercent(tax)
  const preview = period && r !== null && t !== null ? calculateSalary({ hoursH: toScaled(period.total_hours), rateCents: toScaled(r), taxBp: toScaled(t) }) : null

  return (
    <Modal
      open={!!period}
      onClose={() => {
        setKey(null)
        onClose()
      }}
      busy={saving}
      title="Ставка для періоду"
      description={period ? formatPeriod(period.period_start, period.period_end) : undefined}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Скасувати
          </Button>
          <Button
            loading={saving}
            disabled={r === null || t === null}
            onClick={async () => {
              if (!period || r === null || t === null) return
              setSaving(true)
              try {
                await correctSnapshot(period, r, t)
                toast.success('Ставку періоду оновлено')
                setKey(null)
                onClose()
              } catch (e) {
                toast.error((e as Error).message)
              } finally {
                setSaving(false)
              }
            }}
          >
            Зберегти
          </Button>
        </>
      }
    >
      <p className="mb-4 text-sm text-muted">Змінює лише цей період — наприклад, щоб внести історичну ставку. Інші періоди й налаштування не зміняться.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Ставка за годину" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} error={rate && r === null ? 'Некоректна сума' : undefined} />
        <Input label="Податок, %" inputMode="decimal" value={tax} onChange={(e) => setTax(e.target.value)} suffix="%" error={tax && t === null ? 'Від 0 до 100' : undefined} />
      </div>
      {preview && period && (
        <p className="tabular mt-4 rounded-xl bg-surface-2 px-4 py-3 text-sm">
          {formatHours(period.total_hours)} → брутто <b>{formatCents(preview.grossCents, period.currency)}</b>, нетто <b>{formatCents(preview.netCents, period.currency)}</b>
        </p>
      )}
    </Modal>
  )
}
