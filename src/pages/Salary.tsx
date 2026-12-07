import { Fragment, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Download, Lock, LockOpen, Pencil, Settings2, Trash2 } from 'lucide-react'
import { TaxBreakdown, TaxStatusBadge } from '../components/tax/TaxBreakdown'
import { TaxCalculator } from '../components/tax/TaxCalculator'
import { PeriodSummary } from '../components/period/PeriodSummary'
import { PeriodReportCard } from '../components/period/PeriodReportCard'
import { holidayBalances, holidayHistory, withdrawalTax } from '../lib/holiday'
import { periodView, viewManual } from '../lib/tax/view'
import { contractLabel } from '../lib/tax/contracts'
import { getCountry } from '../lib/geo'
import { useData } from '../context/DataContext'
import { useToast } from '../context/ToastContext'
import { PageState } from '../components/PageState'
import { PageHeader } from '../components/ui/PageHeader'
import { Card, CardHeader } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { Input, Select } from '../components/ui/Field'
import { Modal } from '../components/ui/Modal'
import { Badge } from '../components/ui/Badge'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { EmptyState } from '../components/ui/Feedback'
import { cn } from '../components/ui/cn'
import { currentPeriod, payoutCents } from '../lib/selectors'
import { calculateSalary, toScaled } from '../lib/money'
import { formatCents, formatDate, formatHours, formatMoney, formatPeriod } from '../lib/format'
import { parseMoney, parsePercent } from '../lib/validation'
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
  const { settings, periods, today, rule, currency, setFinalized, removePeriod } = useData()
  const toast = useToast()
  const [openId, setOpenId] = useState<string | null>(null)
  const [snapFor, setSnapFor] = useState<PayPeriod | null>(null)
  const [reopen, setReopen] = useState<PayPeriod | null>(null)
  const [toDelete, setToDelete] = useState<PayPeriod | null>(null)
  const [summaryId, setSummaryId] = useState<string | null>(null)
  const cur = useMemo(() => currentPeriod(today, rule, periods), [today, rule, periods])

  if (!settings) return null
  // Sweden only: the holiday fund shows only while the work country is Sweden (its money stays saved otherwise)
  const showHoliday = settings.work_country === 'SE'
  const p = cur.stored
  const view = p ? periodView(p) : viewManual(0, 0, 'manual')
  const sortedPeriods = [...periods].sort((a, b) => (a.period_start < b.period_start ? 1 : -1))
  const summary = sortedPeriods.find((x) => x.id === summaryId) ?? p ?? sortedPeriods[0]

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
        subtitle="Брутто за годинами або окладом, утримання за правилами вашої країни і договору"
        actions={
          <>
            <Button variant="secondary" icon={<Download className="size-4" />} disabled={!periods.length} onClick={() => downloadCsv('istoriia-zarplaty.csv', salaryHistoryCsv(periods))}>
              CSV
            </Button>
            <Link to="/settings">
              <Button variant="secondary" icon={<Settings2 className="size-4" />}>
                Ставка і податки
              </Button>
            </Link>
          </>
        }
      />

      {/* two independent columns so a tall card on one side never leaves an empty box on the other */}
      <div className="grid items-start gap-6 xl:grid-cols-3">
        <div className="grid min-w-0 gap-6 xl:col-span-2">
        <Card>
          <CardHeader title="Поточний період" subtitle={formatPeriod(cur.start, cur.end)} action={p && <PeriodBadge p={p} />} />
          <div className="grid gap-5 p-5 sm:grid-cols-2">
            <dl className="tabular grid content-start gap-3 text-sm">
              <Line label="Відпрацьовано" value={formatHours(p?.total_hours ?? 0)} />
              {(p?.pay_basis ?? settings.pay_basis) === 'monthly' ? (
                <Line label="Оклад" value={formatMoney(p?.monthly_salary_snapshot ?? settings.monthly_salary, currency)} />
              ) : (
                <Line label="Ставка" value={`${formatMoney(p?.hourly_rate_snapshot ?? settings.hourly_rate, currency)} / год`} />
              )}
              <Line label="Країна / договір" value={`${getCountry(p?.work_country ?? settings.work_country)?.nameUk ?? '—'} · ${contractLabel(p?.work_country ?? settings.work_country, p?.contract_type ?? settings.contract_type)}`} />
              <Line label="Дата виплати" value={formatDate(cur.paymentDate)} />
              <div className="pt-1">
                <TaxStatusBadge status={view.status} />
              </div>
            </dl>
            <div className="rounded-lg border border-line bg-surface-2 p-4">
              <TaxBreakdown view={view} currency={p?.currency ?? currency} />
            </div>
          </div>
        </Card>

      {summary && (
        <Card>
          <CardHeader title="Підсумок періоду" subtitle={`Офіційна зарплата, додаткові години${toScaled(summary.holiday_rate ?? 0) > 0 ? ', відпускні' : ''} і фактична сума. Виберіть будь-який період, щоб переглянути або змінити`} />
          <div className="grid gap-4 p-5">
            <Select label="Період" value={summary.id} onChange={(e) => setSummaryId(e.target.value)} containerClassName="sm:max-w-sm">
              {sortedPeriods.map((x) => (
                <option key={x.id} value={x.id}>
                  {formatPeriod(x.period_start, x.period_end)}
                  {x.id === p?.id ? ' · поточний' : x.is_finalized ? ' · закритий' : ''}
                </option>
              ))}
            </Select>
            <PeriodSummary period={summary} />
          </div>
        </Card>
      )}

        <PeriodReportCard defaultPeriodId={p?.id} />
        </div>

        <div className="grid min-w-0 gap-6">
          <TaxCalculator />
          {showHoliday && <HolidayCard />}
        </div>
      </div>

      <Card className="mt-6 overflow-hidden">
        <CardHeader
          title="Історія розрахунків"
          subtitle="Закритий період зберігає ставку, валюту, договір і версію податкових правил. Нові правила його не перераховують"
        />
        {periods.length ? (
          <div className="mt-4 overflow-x-auto">
            <table className="tabular w-full min-w-[960px] text-sm">
              <thead>
                <tr className="border-y border-line bg-surface-2/40 text-left text-xs text-muted">
                  <th className="px-5 py-2.5 font-medium">Період</th>
                  <th className="px-3 py-2.5 text-right font-medium">Години</th>
                  <th className="px-3 py-2.5 text-right font-medium">Ставка</th>
                  <th className="px-3 py-2.5 text-right font-medium">Брутто</th>
                  <th className="px-3 py-2.5 text-right font-medium">Утримання</th>
                  <th className="px-3 py-2.5 text-right font-medium">Нетто</th>
                  <th className="px-3 py-2.5 text-right font-medium">Додат. год.</th>
                  <th className="px-3 py-2.5 text-right font-medium">Отримано</th>
                  <th className="px-3 py-2.5 font-medium">Стан</th>
                  <th className="px-5 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {periods.map((x) => (
                  <Fragment key={x.id}>
                  <tr className="hover:bg-surface-2/30">
                    <td className="px-5 py-3 whitespace-nowrap">{formatPeriod(x.period_start, x.period_end)}</td>
                    <td className="px-3 py-3 text-right">{formatHours(x.total_hours, false)}</td>
                    <td className="px-3 py-3 text-right">{formatMoney(x.hourly_rate_snapshot, x.currency)}</td>
                    <td className="px-3 py-3 text-right">{formatMoney(x.gross_salary, x.currency)}</td>
                    <td className="px-3 py-3 text-right">
                      <button type="button" className="text-muted underline decoration-dotted underline-offset-2 hover:text-fg" onClick={() => setOpenId(openId === x.id ? null : x.id)} aria-expanded={openId === x.id}>
                        {formatMoney(x.tax_amount, x.currency)}
                      </button>
                    </td>
                    <td className="px-3 py-3 text-right">{formatMoney(x.net_salary, x.currency)}</td>
                    <td className="px-3 py-3 text-right">{formatHours(x.black_hours ?? 0, false)}</td>
                    <td className="px-3 py-3 text-right font-semibold">{formatCents(payoutCents(x), x.currency)}</td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap gap-1">
                        <PeriodBadge p={x} />
                        <TaxStatusBadge status={x.tax_status} />
                      </div>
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
                        <Button
                          variant="ghost"
                          size="icon"
                          title={toScaled(x.paid_amount) > 0 ? 'Є виплати: спочатку видаліть їх в «Історії виплат»' : 'Видалити період'}
                          aria-label="Видалити період"
                          disabled={toScaled(x.paid_amount) > 0}
                          onClick={() => setToDelete(x)}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                  {openId === x.id && (
                    <tr>
                      <td colSpan={10} className="bg-surface-2/40 px-5 py-4">
                        <div className="grid gap-6 lg:grid-cols-2">
                          <TaxBreakdown view={periodView(x)} currency={x.currency} defaultOpen />
                          <PeriodSummary period={x} compact />
                        </div>
                      </td>
                    </tr>
                  )}
                  </Fragment>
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
        open={!!toDelete}
        title="Видалити період?"
        confirmLabel="Видалити"
        message={
          toDelete
            ? `${formatPeriod(toDelete.period_start, toDelete.period_end)}: буде видалено період, його додаткові години, змінений звіт і збережені розрахунки. Записи годин залишаться, і застосунок одразу створить період заново за поточними налаштуваннями (початок, день виплати, ставка).`
            : ''
        }
        onClose={() => setToDelete(null)}
        onConfirm={async () => {
          if (!toDelete) return
          try {
            await removePeriod(toDelete.id)
            toast.success('Період видалено і створено заново за поточними налаштуваннями')
          } catch (e) {
            toast.error((e as Error).message)
          }
          setToDelete(null)
        }}
      />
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

function HolidayCard() {
  const { periods, withdrawals, removeWithdrawal, today } = useData()
  const toast = useToast()
  const balances = holidayBalances(periods, withdrawals)
  const [showAll, setShowAll] = useState(false)
  const [taking, setTaking] = useState<{ country: string; currency: string; max: number } | null>(null)
  return (
    <Card>
      <CardHeader
        title="Фонд відпускних 13%"
        subtitle="Тільки Швеція. 13% від офіційної зарплати кожного періоду накопичуються тут і не входять у зарплату на руки"
      />
      <div className="grid gap-4 p-5 text-sm">
        {balances.length ? (
          balances.map((b) => {
            const hist = holidayHistory(periods, b.country, b.currency, withdrawals).reverse()
            const rows = showAll ? hist : hist.slice(0, 8)
            return (
              <div key={b.country + b.currency} className="grid gap-3">
                <p className="text-xs text-muted">{getCountry(b.country)?.nameUk ?? b.country}</p>
                <div className="tabular rounded-xl bg-accent-soft px-4 py-3">
                  <p className="text-xs text-muted">Залишок у фонді</p>
                  <p className="mt-0.5 whitespace-nowrap text-2xl font-semibold text-accent">{formatCents(b.remainingCents, b.currency)}</p>
                </div>
                <dl className="tabular grid grid-cols-2 gap-2">
                  <div className="min-w-0 rounded-lg bg-surface-2 px-3 py-2">
                    <dt className="text-[11px] text-faint">Накопичено</dt>
                    <dd className="truncate font-semibold">{formatCents(b.totalCents, b.currency)}</dd>
                  </div>
                  <div className="min-w-0 rounded-lg bg-surface-2 px-3 py-2">
                    <dt className="text-[11px] text-faint">Взято</dt>
                    <dd className="truncate font-semibold">{formatCents(b.takenCents, b.currency)}</dd>
                  </div>
                </dl>
                <Button variant="secondary" onClick={() => setTaking({ country: b.country, currency: b.currency, max: b.remainingCents })} disabled={b.remainingCents <= 0}>
                  Взяти з фонду
                </Button>
                <div className="tabular text-xs">
                  <div className="flex justify-between border-b border-line pb-1.5 text-faint">
                    <span>Історія</span>
                    <span>Сума · баланс</span>
                  </div>
                  <ul className="divide-y divide-line">
                    {rows.map((h) => (
                      <li key={h.kind + h.periodId} className="flex items-start justify-between gap-3 py-2">
                        <div className="min-w-0">
                          {h.kind === 'in' ? (
                            <>
                              <p className="whitespace-nowrap">{formatPeriod(h.start, h.end)}</p>
                              <p className="text-[11px] text-faint">13% від {formatCents(h.grossCents, b.currency)}</p>
                            </>
                          ) : (
                            <>
                              <p className="whitespace-nowrap">{formatDate(h.start)} · взято</p>
                              {h.comment && <p className="truncate text-[11px] text-faint">{h.comment}</p>}
                            </>
                          )}
                        </div>
                        <div className="flex shrink-0 items-start gap-2">
                          <div className="text-right">
                            <p className={cn('whitespace-nowrap font-medium', h.kind === 'in' ? 'text-accent' : 'text-danger')}>
                              {h.kind === 'in' ? '+' : '−'}
                              {formatCents(Math.abs(h.contributionCents), b.currency)}
                            </p>
                            {h.kind === 'out' && (() => {
                              const w = withdrawals.find((x) => x.id === h.periodId)
                              const t = w && withdrawalTax(periods, { id: w.id, country: w.country, currency: w.currency, taken_on: w.taken_on, amountCents: toScaled(w.amount), created_at: w.created_at }, withdrawals)
                              return t ? (
                                <>
                                  <p className="whitespace-nowrap text-[11px] text-muted">на руки {formatCents(t.netCents, b.currency)}</p>
                                  <p className="whitespace-nowrap text-[11px] text-faint">податок {formatCents(t.taxCents, b.currency)}</p>
                                </>
                              ) : null
                            })()}
                            <p className="whitespace-nowrap text-[11px] text-faint">баланс {formatCents(h.balanceCents, b.currency)}</p>
                          </div>
                          {h.kind === 'out' && (
                            <button
                              type="button"
                              aria-label="Видалити зняття"
                              className="mt-0.5 text-faint hover:text-danger"
                              onClick={async () => {
                                try {
                                  await removeWithdrawal(h.periodId)
                                  toast.success('Зняття видалено, баланс оновлено')
                                } catch (e) {
                                  toast.error((e as Error).message)
                                }
                              }}
                            >
                              <Trash2 className="size-3.5" />
                            </button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
                {hist.length > 8 && (
                  <Button variant="ghost" size="sm" onClick={() => setShowAll(!showAll)} className="justify-self-start">
                    {showAll ? 'Згорнути' : `Уся історія (${hist.length})`}
                  </Button>
                )}
              </div>
            )
          })
        ) : (
          <p className="text-faint">Ще немає. Відпускні рахуються автоматично, коли країна роботи — Швеція.</p>
        )}
      </div>
      {taking && <WithdrawModal fund={taking} today={today} onClose={() => setTaking(null)} />}
    </Card>
  )
}

function WithdrawModal({ fund, today, onClose }: { fund: { country: string; currency: string; max: number }; today: string; onClose(): void }) {
  const { addWithdrawal, periods, withdrawals } = useData()
  const toast = useToast()
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(today)
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const value = parseMoney(amount)
  const error = amount && (value === null || value <= 0) ? 'Вкажіть суму більшу за нуль' : value !== null && toScaled(value) > fund.max ? `У фонді лише ${formatCents(fund.max, fund.currency)}` : undefined
  const taxed = value !== null && value > 0 && !error ? withdrawalTax(periods, { country: fund.country, currency: fund.currency, taken_on: date, amountCents: toScaled(value) }, withdrawals) : null
  const save = async () => {
    if (value === null || value <= 0 || error) return
    setBusy(true)
    try {
      await addWithdrawal({ country: fund.country, currency: fund.currency, amount: value, taken_on: date, comment: comment.trim() || null })
      toast.success(`Взято з фонду: ${formatCents(toScaled(value), fund.currency)}${taxed ? `, на руки ${formatCents(taxed.netCents, fund.currency)}` : ''}`)
      onClose()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      size="sm"
      title="Взяти з фонду відпускних"
      description={`Зараз у фонді ${formatCents(fund.max, fund.currency)}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Скасувати
          </Button>
          <Button onClick={save} loading={busy} disabled={!amount || !!error}>
            Зберегти
          </Button>
        </>
      }
    >
      <div className="grid gap-3">
        <Input label="Сума" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} suffix={fund.currency} error={error} data-autofocus />
        <Input label="Дата" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <Input label="Коментар" placeholder="напр. відпустка в липні" value={comment} onChange={(e) => setComment(e.target.value)} maxLength={500} />
        {taxed && (
          <dl className="tabular grid gap-1.5 rounded-lg bg-surface-2 p-3 text-sm">
            <div className="flex justify-between gap-3">
              <dt className="text-muted">З фонду (брутто)</dt>
              <dd>{formatCents(taxed.grossCents, fund.currency)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-muted">Податок{taxed.table ? ` (таблиця ${taxed.table})` : ''}</dt>
              <dd>− {formatCents(taxed.taxCents, fund.currency)}</dd>
            </div>
            <div className="flex justify-between gap-3 border-t border-line pt-1.5 font-semibold">
              <dt>На руки</dt>
              <dd className="text-accent">{formatCents(taxed.netCents, fund.currency)}</dd>
            </div>
            <p className="text-[11px] text-faint">
              Відпускні оподатковуються як зарплата: суму додано до зарплати періоду {formatPeriod(taxed.period.period_start, taxed.period.period_end)} і застосовано вашу податкову таблицю.
            </p>
          </dl>
        )}
      </div>
    </Modal>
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
  const preview = period && r !== null && t !== null ? calculateSalary({ hoursH: toScaled(period.official_hours ?? period.total_hours), rateCents: toScaled(r), taxBp: toScaled(t) }) : null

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
        <Input label="Ручна оцінка утримань, %" inputMode="decimal" value={tax} onChange={(e) => setTax(e.target.value)} suffix="%" error={tax && t === null ? 'Від 0 до 100' : undefined} hint={period && period.contract_type !== 'manual' ? 'Для цього періоду діють податкові правила; % використовується лише як запасний варіант' : undefined} />
      </div>
      {preview && period && (
        <p className="tabular mt-4 rounded-md bg-surface-2 px-4 py-3 text-sm">
          {formatHours(period.official_hours ?? period.total_hours)} → брутто <b>{formatCents(preview.grossCents, period.currency)}</b>, нетто <b>{formatCents(preview.netCents, period.currency)}</b>
        </p>
      )}
    </Modal>
  )
}
