import { useState } from 'react'
import { Calculator } from 'lucide-react'
import { Card, CardHeader } from '../ui/Card'
import { Input, Select } from '../ui/Field'
import { Segmented } from '../ui/Segmented'
import { TaxBreakdown, TaxStatusBadge } from './TaxBreakdown'
import { useData } from '../../context/DataContext'
import { calculateTax, grossForNet, manualEstimate, supportFor, type TaxContext } from '../../lib/tax/engine'
import { viewFromResult, viewManual } from '../../lib/tax/view'
import { divRound, toScaled } from '../../lib/money'
import { formatCents } from '../../lib/format'
import { parseMoney } from '../../lib/validation'
import { currentPeriod } from '../../lib/selectors'

type Frequency = 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly'

const FREQ: Record<Frequency, string> = {
  hourly: 'За годину',
  daily: 'За день',
  weekly: 'За тиждень',
  monthly: 'За місяць',
  yearly: 'За рік',
}

/**
 * Convert an amount to one monthly pay run (minor units).
 * weekly × 52 / 12 and yearly / 12 are calendar averages; hourly and daily use the
 * hours / days the user enters.
 */
function toMonthly(cents: number, f: Frequency, hoursH: number, days: number): number {
  switch (f) {
    case 'hourly':
      return divRound(cents * hoursH, 100)
    case 'daily':
      return cents * days
    case 'weekly':
      return divRound(cents * 52, 12)
    case 'monthly':
      return cents
    case 'yearly':
      return divRound(cents, 12)
  }
}

/** Gross ↔ net calculator for the saved tax settings; one month is one pay run. */
export function TaxCalculator() {
  const { settings, today, rule, periods, currency } = useData()
  const [amount, setAmount] = useState(() => (settings ? String(Number(settings.hourly_rate) || '') : ''))
  const [freq, setFreq] = useState<Frequency>('hourly')
  const [hours, setHours] = useState('168')
  const [days, setDays] = useState('21')
  const [mode, setMode] = useState<'gross' | 'net'>(settings?.calc_mode ?? 'gross')
  if (!settings) return null

  const payDate = currentPeriod(today, rule, periods).paymentDate
  const ctx: TaxContext = {
    workCountry: settings.work_country,
    taxResidence: settings.tax_residence,
    contract: settings.contract_type,
    payDate,
    taxYear: settings.tax_year,
    params: settings.tax_params,
  }
  const support = supportFor(ctx)
  const a = parseMoney(amount)
  const h = parseMoney(hours)
  const d = Number.parseInt(days, 10)
  const valid = a !== null && (freq !== 'hourly' || h !== null) && (freq !== 'daily' || (d > 0 && d <= 31))
  const monthly = valid ? toMonthly(toScaled(a), freq, toScaled(h ?? 0), d || 0) : null

  let view = null
  if (monthly !== null) {
    if (support.status === 'full' || support.status === 'partial') {
      view = viewFromResult(mode === 'gross' ? calculateTax(ctx, monthly) : grossForNet(ctx, monthly))
    } else {
      const bp = toScaled(settings.tax_percentage)
      if (mode === 'gross') {
        const m = manualEstimate(monthly, bp)
        view = viewManual(monthly, m.taxCents, support.status === 'manual' ? 'manual' : 'unsupported', support.reason)
      } else {
        // gross = net / (1 − p); manual estimate only
        const gross = bp >= 10_000 ? monthly : divRound(monthly * 10_000, 10_000 - bp)
        view = viewManual(gross, gross - monthly, support.status === 'manual' ? 'manual' : 'unsupported', support.reason)
      }
    }
  }

  return (
    <Card>
      <CardHeader title="Податковий калькулятор" subtitle="За вашими податковими налаштуваннями, один місяць" action={<Calculator className="size-4 text-muted" />} />
      <div className="grid gap-4 p-5">
        <Segmented<'gross' | 'net'>
          ariaLabel="Режим розрахунку"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'gross', label: 'Брутто → нетто' },
            { value: 'net', label: 'Нетто → брутто' },
          ]}
          className="w-full"
        />
        <div className="grid grid-cols-2 gap-3">
          <Input label={mode === 'gross' ? 'Сума брутто' : 'Бажане нетто'} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} error={amount && a === null ? 'Число' : undefined} />
          <Select label="Період" value={freq} onChange={(e) => setFreq(e.target.value as Frequency)}>
            {(Object.keys(FREQ) as Frequency[]).map((f) => (
              <option key={f} value={f}>
                {FREQ[f]}
              </option>
            ))}
          </Select>
        </div>
        {freq === 'hourly' && <Input label="Годин на місяць" inputMode="decimal" value={hours} onChange={(e) => setHours(e.target.value)} suffix="год" />}
        {freq === 'daily' && <Input label="Робочих днів на місяць" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} />}
        {view ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-muted">
              <span>Місячна сума: {formatCents(monthly ?? 0, currency)}</span>
              <TaxStatusBadge status={view.status} />
            </div>
            <TaxBreakdown view={view} currency={currency} />
            {freq !== 'monthly' && (
              <p className="text-xs text-faint">
                {freq === 'weekly' ? 'Тиждень × 52 / 12.' : freq === 'yearly' ? 'Рік / 12; річні пороги враховано помісячно.' : ''} Розрахунок одного місяця; річний перерахунок у декларації може відрізнятися.
              </p>
            )}
          </>
        ) : (
          <p className="text-sm text-faint">Введіть суму</p>
        )}
      </div>
    </Card>
  )
}
