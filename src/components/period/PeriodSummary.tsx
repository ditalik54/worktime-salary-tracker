import { useState, type FormEvent } from 'react'
import { useData } from '../../context/DataContext'
import { useToast } from '../../context/ToastContext'
import { Button } from '../ui/Button'
import { Input } from '../ui/Field'
import { formatCents, formatHours, formatMoney } from '../../lib/format'
import { toScaled } from '../../lib/money'
import { parseHours } from '../../lib/validation'
import { holidayBalanceUntil } from '../../lib/holiday'
import { payoutCents } from '../../lib/selectors'
import { cn } from '../ui/cn'
import type { PayPeriod } from '../../types/db'

/**
 * End-of-period financial summary: official salary, deductions, holiday pay (Sweden),
 * black hours with their pay, and the actual total. Black hours are edited here.
 */
export function PeriodSummary({ period, compact }: { period: PayPeriod; compact?: boolean }) {
  const { periods } = useData()
  const c = period.currency
  const holiday = toScaled(period.holiday_rate ?? 0) > 0
  const rate = Number(period.holiday_rate ?? 0)
  const black = toScaled(period.black_hours ?? 0)
  const rows: Array<{ n: number; label: string; value: string; strong?: boolean; muted?: boolean; hide?: boolean }> = [
    { n: 1, label: 'Офіційна зарплата до податків', value: formatMoney(period.gross_salary, c) },
    { n: 2, label: 'Податки та утримання', value: `− ${formatMoney(period.tax_amount, c)}` },
    { n: 3, label: 'Офіційна зарплата після податків', value: formatMoney(period.net_salary, c), strong: true },
    { n: 4, label: `Відпускні ${rate}% з офіційної зарплати (за період)`, value: formatMoney(period.holiday_pay ?? 0, c), hide: !holiday },
    { n: 5, label: 'Чорні години', value: formatHours(period.black_hours ?? 0) },
    { n: 6, label: 'Оплата чорних годин', value: formatMoney(period.black_pay ?? 0, c), muted: !black },
    { n: 7, label: `Відпускні ${rate}% на чорні години`, value: formatMoney(period.black_holiday_pay ?? 0, c), muted: !black, hide: !holiday },
    { n: 8, label: holiday ? 'Чорні години разом з відпускними' : 'Чорні години разом', value: formatMoney(period.black_total ?? 0, c), muted: !black },
    { n: 9, label: 'Фактично отримано за період', value: formatCents(payoutCents(period), c), strong: true },
    { n: 10, label: `Накопичені відпускні ${rate}% (баланс)`, value: formatCents(holidayBalanceUntil(periods, period), c), hide: !holiday },
  ]
  return (
    <div className={cn('grid gap-4', !compact && 'lg:grid-cols-[1fr_16rem]')}>
      <dl className="tabular grid content-start gap-2 text-sm">
        {rows
          .filter((r) => !r.hide)
          .map((r) => (
            <div key={r.n} className={cn('flex items-baseline justify-between gap-3', r.n === 9 && 'border-t border-line pt-2')}>
              <dt className="text-muted">{r.label}</dt>
              <dd className={cn('text-right whitespace-nowrap', r.strong && 'font-semibold', r.muted && 'text-faint')}>{r.value}</dd>
            </div>
          ))}
        {holiday && (
          <p className="text-xs text-faint">
            Відпускні з офіційної зарплати накопичуються окремо і не входять у суму «Фактично отримано». На чорні години {rate}% додається одразу.
          </p>
        )}
      </dl>
      <BlackHoursForm period={period} />
    </div>
  )
}

function BlackHoursForm({ period }: { period: PayPeriod }) {
  const { setBlackHours } = useData()
  const toast = useToast()
  const stored = String(Number(period.black_hours ?? 0))
  const [value, setValue] = useState(stored)
  const [key, setKey] = useState(period.id + stored)
  const [saving, setSaving] = useState(false)
  if (key !== period.id + stored) {
    setKey(period.id + stored)
    setValue(stored)
  }
  const hours = value.trim() === '' ? 0 : parseHours(value)
  const invalid = hours === null || hours > 744

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (invalid || hours === null) return
    setSaving(true)
    try {
      await setBlackHours(period.id, hours)
      toast.success('Чорні години збережено, суми перераховано')
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} className="grid content-start gap-3 rounded-md border border-line bg-surface-2/50 p-4" noValidate>
      <Input
        label="Чорні години за період"
        inputMode="decimal"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        suffix="год"
        error={invalid ? 'Від 0 до 744, до двох знаків після коми' : undefined}
        hint="Загальна кількість за весь період. Без податків, не потрапляє в офіційний звіт"
      />
      <Button type="submit" variant="secondary" loading={saving} disabled={invalid || value === stored}>
        Зберегти години
      </Button>
    </form>
  )
}
