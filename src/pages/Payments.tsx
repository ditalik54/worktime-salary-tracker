import { useMemo, useState } from 'react'
import { CheckCircle2, ChevronDown, Download, Pencil, Plus, Receipt, Trash2 } from 'lucide-react'
import { useData } from '../context/DataContext'
import { TaxBreakdown, TaxStatusBadge } from '../components/tax/TaxBreakdown'
import { periodView } from '../lib/tax/view'
import type { TaxCalculationRow } from '../types/db'
import { useToast } from '../context/ToastContext'
import { PageState } from '../components/PageState'
import { PageHeader } from '../components/ui/PageHeader'
import { Card } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { StatCard } from '../components/ui/StatCard'
import { EmptyState } from '../components/ui/Feedback'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { Segmented } from '../components/ui/Segmented'
import { StatusBadge } from '../components/StatusBadge'
import { PaymentFormModal } from '../components/forms/PaymentFormModal'
import { payoutCents, remainingCents } from '../lib/selectors'
import { toScaled } from '../lib/money'
import { formatCents, formatDate, formatDateTime, formatHours, formatMoney, formatPeriod } from '../lib/format'
import { PAYMENT_TYPE_LABEL } from '../lib/payments'
import { downloadCsv } from '../lib/csv'
import { paymentsCsv, salaryHistoryCsv } from '../lib/exports'
import { cn } from '../components/ui/cn'
import type { PayPeriod, PaymentStatus, PaymentType, SalaryPayment } from '../types/db'

export default function Payments() {
  return (
    <PageState>
      <PaymentsContent />
    </PageState>
  )
}

type Filter = 'all' | PaymentStatus

function PaymentsContent() {
  const { periods, payments, currency, removePayment, today, taxCalcs } = useData()
  const toast = useToast()
  const [filter, setFilter] = useState<Filter>('all')
  const [open, setOpen] = useState<string | null>(null)
  const [form, setForm] = useState<{ period: PayPeriod | null; payment?: SalaryPayment | null; preset?: { type: PaymentType; amountCents?: number } } | null>(null)
  const [toDelete, setToDelete] = useState<SalaryPayment | null>(null)

  const byPeriod = useMemo(() => {
    const m = new Map<string, SalaryPayment[]>()
    for (const p of payments) m.set(p.pay_period_id, [...(m.get(p.pay_period_id) ?? []), p])
    return m
  }, [payments])

  const totals = useMemo(() => {
    const received = payments.reduce((a, p) => a + toScaled(p.amount), 0)
    const outstanding = periods.filter((p) => p.is_finalized || p.period_end < today).reduce((a, p) => a + remainingCents(p), 0)
    const advances = payments.filter((p) => p.payment_type === 'advance').reduce((a, p) => a + toScaled(p.amount), 0)
    return { received, outstanding, advances }
  }, [payments, periods, today])

  const list = periods.filter((p) => filter === 'all' || p.status === filter)

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Історія виплат"
        subtitle="Розрахункова зарплата та фактично отримані гроші по кожному періоду"
        actions={
          <>
            <Button variant="secondary" icon={<Download className="size-4" />} disabled={!payments.length} onClick={() => downloadCsv('vyplaty.csv', paymentsCsv(payments, periods))}>
              Виплати CSV
            </Button>
            <Button variant="secondary" icon={<Download className="size-4" />} disabled={!periods.length} onClick={() => downloadCsv('istoriia-zarplaty.csv', salaryHistoryCsv(periods))}>
              Періоди CSV
            </Button>
            <Button icon={<Plus className="size-4" />} disabled={!periods.length} onClick={() => setForm({ period: periods[0] ?? null })}>
              Записати виплату
            </Button>
          </>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatCard label="Отримано" hint="за весь час" value={formatCents(totals.received, currency)} tone="success" icon={<CheckCircle2 />} />
        <StatCard label="Борг" hint="завершені періоди" value={formatCents(totals.outstanding, currency)} tone="warning" icon={<Receipt />} />
        <StatCard label="Аванси всього" value={formatCents(totals.advances, currency)} className="col-span-2 lg:col-span-1" />
      </div>

      <div className="mb-4 overflow-x-auto">
        <Segmented<Filter>
          value={filter}
          onChange={setFilter}
          ariaLabel="Фільтр статусу"
          options={[
            { value: 'all', label: 'Усі' },
            { value: 'pending', label: 'Очікуються' },
            { value: 'partially_paid', label: 'Частково' },
            { value: 'paid', label: 'Виплачено' },
          ]}
        />
      </div>

      {list.length === 0 ? (
        <Card>
          <EmptyState icon={<Receipt className="size-5" />} title="Немає періодів" text="Періоди створюються автоматично після запису годин." />
        </Card>
      ) : (
        <div className="grid gap-3">
          {list.map((p) => {
            const pays = byPeriod.get(p.id) ?? []
            const isOpen = open === p.id
            const rem = remainingCents(p)
            const overpaid = toScaled(p.paid_amount) - payoutCents(p)
            return (
              <Card key={p.id} className="overflow-hidden">
                <button
                  className="flex w-full flex-col gap-3 p-4 text-left transition-colors hover:bg-surface-2/30 sm:p-5 lg:flex-row lg:items-center"
                  onClick={() => setOpen(isOpen ? null : p.id)}
                  aria-expanded={isOpen}
                >
                  <div className="flex min-w-0 items-center justify-between gap-3 lg:w-72 lg:flex-none">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">{formatPeriod(p.period_start, p.period_end)}</p>
                      <p className="mt-0.5 text-xs text-muted">
                        Виплата {formatDate(p.payment_date)} · {formatHours(p.total_hours)}
                      </p>
                    </div>
                    <span className="lg:hidden">
                      <StatusBadge status={p.status} />
                    </span>
                  </div>
                  <dl className="tabular grid flex-1 grid-cols-3 gap-2 text-sm sm:grid-cols-5">
                    <Cell label="Брутто" value={formatMoney(p.gross_salary, p.currency)} className="hidden sm:block" />
                    <Cell label="Утримання" value={formatMoney(p.tax_amount, p.currency)} className="hidden sm:block" />
                    {toScaled(p.black_total ?? 0) > 0 ? (
                      <Cell label="До виплати" value={formatCents(payoutCents(p), p.currency)} strong />
                    ) : (
                      <Cell label="Нетто" value={formatMoney(p.net_salary, p.currency)} strong />
                    )}
                    <Cell label="Виплачено" value={formatMoney(p.paid_amount, p.currency)} />
                    <Cell label={overpaid > 0 ? 'Переплата' : 'Залишок'} value={formatCents(overpaid > 0 ? overpaid : rem, p.currency)} tone={rem > 0 ? 'accent' : undefined} />
                  </dl>
                  <div className="hidden items-center gap-3 lg:flex">
                    <StatusBadge status={p.status} />
                    <ChevronDown className={cn('size-4 text-muted transition-transform', isOpen && 'rotate-180')} />
                  </div>
                </button>
                {isOpen && (
                  <div className="animate-fade-in border-t border-line bg-surface-2/20 px-4 py-4 sm:px-5">
                    {pays.length ? (
                      <ul className="mb-4 divide-y divide-line rounded-lg border border-line bg-surface">
                        {pays.map((x) => (
                          <li key={x.id} className="flex items-center gap-3 px-4 py-2.5">
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-medium">
                                {PAYMENT_TYPE_LABEL[x.payment_type]} <span className="font-normal text-muted">· {formatDate(x.payment_date)}</span>
                              </p>
                              {x.comment && <p className="truncate text-xs text-muted">{x.comment}</p>}
                            </div>
                            <span className="tabular text-sm font-semibold">{formatMoney(x.amount, p.currency)}</span>
                            <Button variant="ghost" size="icon" aria-label="Редагувати виплату" onClick={() => setForm({ period: p, payment: x })}>
                              <Pencil className="size-4" />
                            </Button>
                            <Button variant="ghost" size="icon" aria-label="Видалити виплату" className="hover:text-danger" onClick={() => setToDelete(x)}>
                              <Trash2 className="size-4" />
                            </Button>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mb-4 text-sm text-muted">Виплат за цей період ще не було.</p>
                    )}
                    <div className="mb-4 grid gap-4 md:grid-cols-2">
                      <div className="rounded-lg border border-line bg-surface p-4">
                        <div className="mb-3 flex items-center justify-between gap-2">
                          <span className="text-[13px] font-medium">Розрахунок утримань</span>
                          <TaxStatusBadge status={p.tax_status} />
                        </div>
                        <TaxBreakdown view={periodView(p)} currency={p.currency} />
                      </div>
                      <CalcHistory rows={taxCalcs.filter((c) => c.pay_period_id === p.id)} currency={p.currency} />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {rem > 0 && (
                        <Button variant="success" size="sm" icon={<CheckCircle2 className="size-4" />} onClick={() => setForm({ period: p, preset: { type: 'salary', amountCents: rem } })}>
                          Позначити виплаченим ({formatCents(rem, p.currency)})
                        </Button>
                      )}
                      <Button variant="secondary" size="sm" icon={<Plus className="size-4" />} onClick={() => setForm({ period: p, preset: { type: 'advance' } })}>
                        Аванс
                      </Button>
                      <Button variant="secondary" size="sm" icon={<Plus className="size-4" />} onClick={() => setForm({ period: p, preset: { type: 'partial' } })}>
                        Часткова виплата
                      </Button>
                    </div>
                  </div>
                )}
              </Card>
            )
          })}
        </div>
      )}

      <PaymentFormModal open={!!form} period={form?.period ?? null} payment={form?.payment} preset={form?.preset} onClose={() => setForm(null)} />
      <ConfirmDialog
        open={!!toDelete}
        title="Видалити виплату?"
        confirmLabel="Видалити"
        message={toDelete && `${PAYMENT_TYPE_LABEL[toDelete.payment_type]} ${formatMoney(toDelete.amount, currency)} від ${formatDate(toDelete.payment_date)}. Залишок і статус періоду буде перераховано.`}
        onClose={() => setToDelete(null)}
        onConfirm={async () => {
          if (!toDelete) return
          try {
            await removePayment(toDelete.id)
            toast.success('Виплату видалено')
            setToDelete(null)
          } catch (e) {
            toast.error((e as Error).message)
          }
        }}
      />
    </div>
  )
}

function Cell({ label, value, strong, tone, className }: { label: string; value: string; strong?: boolean; tone?: 'accent'; className?: string }) {
  return (
    <div className={cn('min-w-0', className)}>
      <dt className="text-[11px] text-faint">{label}</dt>
      <dd className={cn('truncate', strong && 'font-semibold', tone === 'accent' && 'font-semibold text-accent')}>{value}</dd>
    </div>
  )
}

const REASON: Record<TaxCalculationRow['reason'], string> = {
  period: 'Розрахунок',
  finalized: 'Період закрито',
  payment: 'Виплата',
}

/** Saved calculations for one period (append-only history, newest first). */
function CalcHistory({ rows, currency }: { rows: TaxCalculationRow[]; currency: string }) {
  return (
    <div className="rounded-lg border border-line bg-surface p-4">
      <p className="mb-3 text-[13px] font-medium">Збережені розрахунки</p>
      {rows.length ? (
        <ul className="tabular grid max-h-60 gap-2 overflow-y-auto text-[13px]">
          {rows.map((r) => (
            <li key={r.id} className="flex items-start justify-between gap-3 border-b border-line pb-2 last:border-0">
              <div className="min-w-0">
                <p>
                  {REASON[r.reason]} <span className="text-muted">· {formatDateTime(r.calculated_at)}</span>
                </p>
                <p className="truncate text-xs text-faint">
                  {r.rule_version ?? (r.status === 'manual' ? 'ручна оцінка' : 'не підтримується')} · {r.work_country}/{r.contract_type}
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p className="font-medium">{formatMoney(r.net, r.currency || currency)}</p>
                <p className="text-xs text-faint">з {formatMoney(r.gross, r.currency || currency)}</p>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">Ще немає. Розрахунок зберігається при обчисленні, закритті періоду і кожній виплаті.</p>
      )}
    </div>
  )
}
