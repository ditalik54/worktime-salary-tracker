import { useMemo, useState, type FormEvent } from 'react'
import { useData } from '../../context/DataContext'
import { useToast } from '../../context/ToastContext'
import { Button } from '../ui/Button'
import { Input } from '../ui/Field'
import { formatCents, formatHoursH, pluralUk } from '../../lib/format'
import { previewBlackHours } from '../../lib/blackPreview'
import { toScaled } from '../../lib/money'
import { parseHours } from '../../lib/validation'
import { holidayBalanceUntil } from '../../lib/holiday'
import { payoutCents } from '../../lib/selectors'
import { cn } from '../ui/cn'
import type { PayPeriod } from '../../types/db'

/**
 * End-of-period financial summary: worked / black / official hours, official salary,
 * deductions, holiday pay (Sweden), black pay and the actual total.
 * Black hours come out of the worked hours. Typing a number shows a preview of all
 * amounts straight away; nothing is saved until «Зберегти години».
 */
export function PeriodSummary({ period, compact }: { period: PayPeriod; compact?: boolean }) {
  const { periods, withdrawals } = useData()
  const c = period.currency
  const holiday = toScaled(period.holiday_rate ?? 0) > 0
  const rate = Number(period.holiday_rate ?? 0)
  const monthly = (period.pay_basis ?? 'hourly') === 'monthly'
  const se = period.work_country === 'SE'
  const stored = String(Number(period.black_hours ?? 0))
  const [value, setValue] = useState(stored)
  const [key, setKey] = useState(period.id + stored)
  if (key !== period.id + stored) {
    setKey(period.id + stored)
    setValue(stored)
  }
  const parsed = value.trim() === '' ? 0 : parseHours(value)
  const invalid = parsed === null || parsed > 744
  const draft = !invalid && parsed !== null && toScaled(parsed) !== toScaled(period.black_hours ?? 0)
  const f = useMemo(
    () => previewBlackHours(period, periods, draft && parsed !== null ? parsed : Number(period.black_hours ?? 0)),
    [period, periods, draft, parsed],
  )
  const savedF = useMemo(() => previewBlackHours(period, periods, Number(period.black_hours ?? 0)), [period, periods])
  // saved rows show the database values; the preview shows the recomputed ones
  const g = draft
    ? f
    : {
        ...savedF,
        grossCents: toScaled(period.gross_salary),
        taxCents: toScaled(period.tax_amount),
        netCents: toScaled(period.net_salary),
        holidayCents: toScaled(period.holiday_pay ?? 0),
        blackPayCents: toScaled(period.black_pay ?? 0),
        blackTaxCents: toScaled(period.black_tax ?? 0),
        blackNetCents: toScaled(period.black_net ?? period.black_pay ?? 0),
        blackHolidayCents: toScaled(period.black_holiday_pay ?? 0),
        blackTotalCents: toScaled(period.black_total ?? 0),
        payoutCents: payoutCents(period),
      }
  const black = g.blackH > 0
  const taken = withdrawals
    .filter((w) => w.country === period.work_country && w.currency === period.currency && w.taken_on <= period.period_end)
    .reduce((a, w) => a + toScaled(w.amount), 0)
  const balance = holidayBalanceUntil(periods, period) - toScaled(period.holiday_pay ?? 0) + g.holidayCents - taken
  const rows: Array<{ n: number; label: string; value: string; strong?: boolean; muted?: boolean; hide?: boolean }> = [
    { n: 0, label: 'Відпрацьовано годин', value: formatHoursH(g.workedH) },
    { n: 0.5, label: 'Офіційні години (без додаткових)', value: formatHoursH(g.officialH), hide: monthly },
    { n: 1, label: 'Офіційна зарплата до податків', value: formatCents(g.grossCents, c) },
    { n: 2, label: 'Податки та утримання', value: `− ${formatCents(g.taxCents, c)}` },
    { n: 3, label: 'Офіційна зарплата після податків', value: formatCents(g.netCents, c), strong: true },
    { n: 4, label: `Відпускні ${rate}% з офіційної зарплати (за період)`, value: formatCents(g.holidayCents, c), hide: !holiday },
    { n: 5, label: 'Додаткові години', value: formatHoursH(g.blackH) },
    { n: 6, label: se ? 'Додаткові: брутто (ставка × години)' : 'Оплата додаткових годин', value: formatCents(g.blackPayCents, c), muted: !black },
    { n: 6.3, label: 'Додаткові: податок 30%', value: `− ${formatCents(g.blackTaxCents, c)}`, muted: !black, hide: !se },
    { n: 6.6, label: 'Додаткові: після податку', value: formatCents(g.blackNetCents, c), muted: !black, hide: !se },
    { n: 7, label: `Додаткові: відпускні ${rate}% (від суми після податку)`, value: formatCents(g.blackHolidayCents, c), muted: !black, hide: !holiday },
    { n: 8, label: holiday ? 'Додаткові: до виплати (з відпускними)' : 'Додаткові години разом', value: formatCents(g.blackTotalCents, c), muted: !black, strong: se && black },
    {
      n: 8.5,
      label: `Лікарняні (${Number(period.sick_days ?? 0)} ${pluralUk(Number(period.sick_days ?? 0), 'день', 'дні', 'днів')})`,
      value: formatCents(toScaled(period.sick_pay ?? 0), c),
      hide: !toScaled(period.sick_pay ?? 0),
    },
    { n: 9, label: 'Фактично отримано за період', value: formatCents(g.payoutCents, c), strong: true },
    { n: 10, label: `Фонд відпускних ${rate}% на кінець періоду`, value: formatCents(balance, c), hide: !holiday },
  ]
  return (
    <div className={cn('grid gap-4', !compact && 'lg:grid-cols-[1fr_16rem]')}>
      <dl className="tabular grid content-start gap-2 text-sm">
        {draft && (
          <p role="status" className="rounded-md border border-accent/40 bg-accent/10 px-3 py-2 text-xs text-fg">
            Перегляд: як буде з {formatHoursH(f.blackH)} додаткових. Ще не збережено
          </p>
        )}
        {rows
          .filter((r) => !r.hide)
          .map((r) => (
            <div key={r.n} className={cn('flex items-baseline justify-between gap-3', r.n === 9 && 'border-t border-line pt-2')}>
              <dt className="text-muted">{r.label}</dt>
              <dd className={cn('text-right whitespace-nowrap', r.strong && 'font-semibold', r.muted && 'text-faint')}>{r.value}</dd>
            </div>
          ))}
        <p className="text-xs text-faint">
          {monthly ? 'Додаткові години оплачуються окремо від окладу.' : 'Додаткові години віднімаються з відпрацьованих: офіційна зарплата рахується з решти годин.'}
          {holiday && ` Відпускні з офіційної зарплати накопичуються окремо і не входять у суму «Фактично отримано».`}
          {se && ` Додаткові години у Швеції: спершу мінус 30% податку, потім ${rate}% відпускних від суми, що лишилась (ставка × години × 0,70 × 1,13).`}
        </p>
      </dl>
      <BlackHoursForm period={period} value={value} setValue={setValue} stored={stored} invalid={invalid} draft={draft} overWorked={f.overWorked} workedH={f.workedH} />
    </div>
  )
}

function BlackHoursForm({
  period,
  value,
  setValue,
  stored,
  invalid,
  draft,
  overWorked,
  workedH,
}: {
  period: PayPeriod
  value: string
  setValue: (v: string) => void
  stored: string
  invalid: boolean
  draft: boolean
  overWorked: boolean
  workedH: number
}) {
  const { setBlackHours } = useData()
  const toast = useToast()
  const [saving, setSaving] = useState(false)
  const hours = value.trim() === '' ? 0 : parseHours(value)
  const error = invalid ? 'Від 0 до 744, до двох знаків після коми' : overWorked ? `Більше, ніж відпрацьовано (${formatHoursH(workedH)})` : undefined

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (error || hours === null) return
    setSaving(true)
    try {
      await setBlackHours(period.id, hours)
      toast.success('Додаткові години збережено, суми перераховано')
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={submit} className="grid content-start gap-3 rounded-md border border-line bg-surface-2/50 p-4" noValidate>
      <Input
        label="Додаткові години за період"
        inputMode="decimal"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        suffix="год"
        error={error}
        hint="Скільки з відпрацьованих годин оплатять як додаткові. Суми зліва одразу показують, скільки вийде"
      />
      <Button type="submit" variant="secondary" loading={saving} disabled={!!error || !draft}>
        Зберегти години
      </Button>
      {draft && (
        <Button type="button" variant="ghost" onClick={() => setValue(stored)}>
          Скасувати перегляд
        </Button>
      )}
    </form>
  )
}
