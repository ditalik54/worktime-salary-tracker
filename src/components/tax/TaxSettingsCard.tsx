import { useMemo, useState, type FormEvent } from 'react'
import { ExternalLink } from 'lucide-react'
import { Card, CardHeader } from '../ui/Card'
import { Button } from '../ui/Button'
import { Checkbox, Input, Select } from '../ui/Field'
import { Combobox, type ComboOption } from '../ui/Combobox'
import { Segmented } from '../ui/Segmented'
import { TaxStatusBadge } from './TaxBreakdown'
import { useData } from '../../context/DataContext'
import { useToast } from '../../context/ToastContext'
import { selectableCountries, CURRENCIES_SORTED, currencySymbol, defaultCurrencyFor, flagEmoji, getCountry, getCurrency } from '../../lib/geo'
import { contractsFor } from '../../lib/tax/contracts'
import { availableYears, rulesFor, supportFor } from '../../lib/tax/engine'
import { cleanParams, paramsFor } from '../../lib/tax/paramsCatalog'
import { currentPeriod } from '../../lib/selectors'
import { parsePercent } from '../../lib/validation'
import type { UserSettings } from '../../types/db'

const toCountryOption = (c: ReturnType<typeof selectableCountries>[number]): ComboOption => ({
  value: c.code,
  label: c.nameUk,
  keywords: `${c.nameEn} ${c.currency}`,
  leading: <span aria-hidden>{flagEmoji(c.code)}</span>,
  trailing: c.code,
})

const currencyOptions: ComboOption[] = CURRENCIES_SORTED.map((c) => ({
  value: c.code,
  label: `${c.code} — ${c.nameUk}`,
  keywords: c.nameEn,
  trailing: currencySymbol(c.code),
  group: c.historical ? 'Історичні' : 'Чинні валюти',
}))

export function TaxSettings() {
  const { settings } = useData()
  if (!settings) return null
  return <TaxSettingsForm key={JSON.stringify(settings)} settings={settings} />
}

function TaxSettingsForm({ settings }: { settings: UserSettings }) {
  const { saveSettings, today, rule, periods } = useData()
  const toast = useToast()
  const [country, setCountry] = useState(settings.work_country)
  const countryOptions = selectableCountries(settings.work_country, settings.tax_residence).map(toCountryOption)
  const [residence, setResidence] = useState(settings.tax_residence)
  const [currency, setCurrency] = useState(settings.currency)
  const [currencyManual, setCurrencyManual] = useState(settings.currency_manual)
  const [contract, setContract] = useState(settings.contract_type)
  const [year, setYear] = useState(settings.tax_year ? String(settings.tax_year) : 'auto')
  const [mode, setMode] = useState(settings.calc_mode)
  const [params, setParams] = useState<Record<string, boolean | number | undefined>>(settings.tax_params ?? {})
  const [manualPct, setManualPct] = useState(String(Number(settings.tax_percentage)))
  const [saving, setSaving] = useState(false)

  const contracts = contractsFor(country)
  const payDate = useMemo(() => currentPeriod(today, rule, periods).paymentDate, [today, rule, periods])
  const years = availableYears(country, contract)
  const support = supportFor({ workCountry: country, taxResidence: residence, contract, payDate, taxYear: year === 'auto' ? null : Number(year) })
  const paramDefs = paramsFor(country, contract)
  const needsManual = support.status === 'manual' || support.status === 'unsupported'
  const pct = parsePercent(manualPct)
  const legacyCurrency = !getCurrency(currency)

  const changeCountry = (c: string) => {
    if (residence === country) setResidence(c)
    if (!currencyManual) setCurrency(defaultCurrencyFor(c))
    const list = contractsFor(c)
    if (!list.some((x) => x.code === contract)) setContract(list[0].code)
    setYear('auto')
    setCountry(c)
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (pct === null) return
    setSaving(true)
    try {
      await saveSettings({
        work_country: country,
        tax_residence: residence,
        currency,
        currency_manual: currencyManual,
        contract_type: contract,
        tax_year: year === 'auto' ? null : Number(year),
        calc_mode: mode,
        tax_params: cleanParams(country, contract, params),
        tax_percentage: pct,
      })
      toast.success('Податкові налаштування збережено. Закриті періоди не змінено.')
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card>
      <CardHeader title="Податки і країна" subtitle="Країна роботи, податкове резидентство, валюта і тип договору" action={<TaxStatusBadge status={support.status} />} />
      <form onSubmit={submit} className="grid gap-4 p-5" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <Combobox label="Країна роботи" value={country} options={countryOptions} onChange={changeCountry} searchPlaceholder="Назва або код країни" />
          <Combobox
            label="Податкове резидентство"
            value={residence}
            options={countryOptions}
            onChange={setResidence}
            searchPlaceholder="Назва або код країни"
            hint={residence !== country ? 'Відрізняється від країни роботи' : undefined}
          />
        </div>

        <Combobox
          label="Валюта розрахунку"
          value={currency}
          options={legacyCurrency ? [{ value: currency, label: `${currency} (поза європейським списком)` }, ...currencyOptions] : currencyOptions}
          onChange={(c) => {
            setCurrency(c)
            setCurrencyManual(c !== defaultCurrencyFor(country))
          }}
          searchPlaceholder="Код або назва валюти"
          hint={
            currencyManual ? (
              <button type="button" className="text-info hover:underline" onClick={() => { setCurrency(defaultCurrencyFor(country)); setCurrencyManual(false) }}>
                Обрано вручну. Повернути валюту країни ({defaultCurrencyFor(country)})
              </button>
            ) : (
              `Валюта країни роботи: ${getCountry(country)?.nameUk ?? country}. Зміна валюти не перераховує закриті періоди.`
            )
          }
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Тип договору" value={contract} onChange={(e) => { setContract(e.target.value); setYear('auto') }}>
            {contracts.map((c) => {
              const verified = c.code !== 'manual' && rulesFor(country, c.code).length > 0
              return (
                <option key={c.code} value={c.code}>
                  {c.label}
                  {c.code === 'manual' ? '' : verified ? '' : ' — не підтримується'}
                </option>
              )
            })}
          </Select>
          <Select label="Податковий рік" value={year} onChange={(e) => setYear(e.target.value)} disabled={contract === 'manual'} hint="Автоматично — за датою виплати періоду">
            <option value="auto">Автоматично</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {country === 'GB' ? `${y}/${String(y + 1).slice(2)}` : y}
              </option>
            ))}
          </Select>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium text-muted">Режим розрахунку в калькуляторі</span>
          <Segmented<'gross' | 'net'>
            ariaLabel="Режим розрахунку"
            value={mode}
            onChange={setMode}
            options={[
              { value: 'gross', label: 'Від брутто до нетто' },
              { value: 'net', label: 'Від нетто до брутто' },
            ]}
            className="w-full sm:w-auto"
          />
        </div>

        {paramDefs.length > 0 && (
          <fieldset className="grid gap-3 rounded-md border border-line px-4 py-3.5">
            <legend className="px-1 text-[13px] font-medium text-muted">Персональні параметри</legend>
            {paramDefs.map((d) =>
              d.choices ? (
                <Select
                  key={d.key}
                  label={d.label}
                  hint={d.hint}
                  value={String(params[d.key] ?? d.choices.fallback)}
                  onChange={(e) => setParams((p) => ({ ...p, [d.key]: Number(e.target.value) }))}
                >
                  {Array.from({ length: d.choices.max - d.choices.min + 1 }, (_, i) => d.choices!.min + i).map((v) => (
                    <option key={v} value={v}>
                      Таблиця {v}
                    </option>
                  ))}
                </Select>
              ) : (
                <Checkbox
                  key={d.key}
                  label={d.label}
                  hint={d.hint}
                  checked={!!params[d.key]}
                  onChange={(e) => setParams((p) => ({ ...p, [d.key]: e.target.checked }))}
                />
              ),
            )}
          </fieldset>
        )}

        <StatusPanel support={support} />

        {needsManual && (
          <Input
            label="Ручна оцінка утримань"
            inputMode="decimal"
            value={manualPct}
            onChange={(e) => setManualPct(e.target.value)}
            suffix="%"
            error={pct === null ? 'Від 0 до 100' : undefined}
            hint="Ваша власна оцінка. Це не офіційний податковий розрахунок."
          />
        )}

        <div>
          <Button type="submit" loading={saving} disabled={pct === null}>
            Зберегти
          </Button>
        </div>
      </form>
    </Card>
  )
}

function StatusPanel({ support }: { support: ReturnType<typeof supportFor> }) {
  const r = support.rule
  return (
    <div className="rounded-md border border-line bg-surface-2 px-4 py-3 text-[13px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">Статус розрахунку</span>
        <TaxStatusBadge status={support.status} />
      </div>
      {r ? (
        <>
          <p className="mt-1.5 text-muted">
            Правила {r.version}, податковий рік {r.taxYear}, діють {r.effectiveFrom.split('-').reverse().join('.')}–{r.effectiveTo.split('-').reverse().join('.')}. Перевірено{' '}
            {r.lastVerified.split('-').reverse().join('.')}.
          </p>
          {r.limitations.length > 0 && (
            <ul className="mt-2 grid list-disc gap-1 pl-4 text-xs text-muted">
              {r.limitations.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          )}
          <ul className="mt-2 grid gap-1 text-xs">
            {r.sources.map((s) => (
              <li key={s.url}>
                <a href={s.url} target="_blank" rel="noreferrer noopener" className="inline-flex items-start gap-1 text-info hover:underline">
                  <ExternalLink className="mt-0.5 size-3 shrink-0" />
                  <span>{s.title}</span>
                </a>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="mt-1.5 text-muted">
          {support.reason} {support.status === 'unsupported' && 'Результат не вигадується: використовується ваша ручна оцінка нижче.'}
        </p>
      )}
    </div>
  )
}
