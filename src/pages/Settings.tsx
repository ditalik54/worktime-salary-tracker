import { useState, type FormEvent } from 'react'
import type { UserSettings } from '../types/db'
import { Download, KeyRound, LogOut, Monitor, Moon, Sun, Upload } from 'lucide-react'
import { isOffline } from '../lib/supabase'
import { localWrite } from '../lib/localWrites'
import { backupSummary, exportBackup, parseBackup, restoreBackup, type Backup } from '../services/backup'
import { saveTextFile } from '../lib/download'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { useData } from '../context/DataContext'
import { useAuth } from '../context/AuthContext'
import { useTheme, type ThemePref } from '../context/ThemeContext'
import { useToast } from '../context/ToastContext'
import { PageState } from '../components/PageState'
import { PageHeader } from '../components/ui/PageHeader'
import { Card, CardHeader } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { Input, PasswordInput, Select } from '../components/ui/Field'
import { cn } from '../components/ui/cn'
import { parseMoney } from '../lib/validation'
import { formatPeriod, formatDate } from '../lib/format'
import { currencySymbol } from '../lib/geo'
import { Segmented } from '../components/ui/Segmented'
import { TaxSettings } from '../components/tax/TaxSettingsCard'
import { paymentDateFor, periodForDate } from '../lib/periods'
import { downloadCsv } from '../lib/csv'
import { entriesCsv, monthlySummaryCsv, objectStatsCsv, paymentsCsv, salaryHistoryCsv } from '../lib/exports'

export default function Settings() {
  return (
    <PageState>
      <SettingsContent />
    </PageState>
  )
}

function SettingsContent() {
  return (
    <div className="animate-fade-in">
      <PageHeader title="Налаштування" subtitle="Ставка, податки і країна, розрахункові періоди, профіль і ваші дані" />
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="grid content-start gap-6">
          <SalarySettings />
          <ProfileSettings />
        </div>
        <div className="grid content-start gap-6">
          <TaxSettings />
          <ThemeSettings />
        </div>
        <ExportSettings />
        <BackupSettings />
        {!isOffline && <AccountSettings />}
      </div>
    </div>
  )
}

function SalarySettings() {
  const { settings } = useData()
  if (!settings) return null
  // re-mount (and re-initialise the form) whenever the saved settings change
  return <SalarySettingsForm key={JSON.stringify(settings)} settings={settings} />
}

function SalarySettingsForm({ settings }: { settings: UserSettings }) {
  const { saveSettings, today } = useData()
  const toast = useToast()
  const [rate, setRate] = useState(String(Number(settings.hourly_rate)))
  const [basis, setBasis] = useState(settings.pay_basis)
  const [monthly, setMonthly] = useState(String(Number(settings.monthly_salary)))
  const currency = settings.currency
  const [paymentDay, setPaymentDay] = useState(String(settings.payment_day))
  const [startDay, setStartDay] = useState(String(settings.period_start_day))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)


  const sd = Number(startDay) || 10
  const pd = Number(paymentDay) || 25
  const example = periodForDate(today, { startDay: sd, paymentDay: pd })

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const errs: Record<string, string> = {}
    const r = parseMoney(rate)
    const m = parseMoney(monthly)
    if (r === null) errs.rate = 'Введіть ставку, напр. 30 або 32.50'
    if (m === null) errs.monthly = 'Введіть суму, напр. 4806'
    setErrors(errs)
    if (r === null || m === null) return
    setSaving(true)
    try {
      await saveSettings({ hourly_rate: r, pay_basis: basis, monthly_salary: m, payment_day: pd, period_start_day: sd })
      toast.success('Налаштування збережено. Закриті періоди не змінено.')
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card>
      <CardHeader title="Зарплата і періоди" subtitle="Нові значення застосовуються до поточного і майбутніх періодів" />
      <form onSubmit={submit} className="grid gap-4 p-5" noValidate>
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium text-muted">Оплата</span>
          <Segmented<'hourly' | 'monthly'>
            ariaLabel="Спосіб оплати"
            value={basis}
            onChange={setBasis}
            options={[
              { value: 'hourly', label: 'Погодинна' },
              { value: 'monthly', label: 'Місячний оклад' },
            ]}
            className="w-full sm:w-auto"
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Ставка за годину"
            inputMode="decimal"
            value={rate}
            onChange={(e) => setRate(e.target.value)}
            error={errors.rate}
            suffix={currencySymbol(currency)}
            hint={basis === 'hourly' ? "Об'єкт може мати власну ставку" : 'Для оцінок і статистики'}
          />
          <Input
            label="Місячний оклад (брутто)"
            inputMode="decimal"
            value={monthly}
            onChange={(e) => setMonthly(e.target.value)}
            error={errors.monthly}
            suffix={currencySymbol(currency)}
            disabled={basis !== 'monthly'}
            hint="Брутто за один розрахунковий період"
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Початок періоду (день місяця)" value={startDay} onChange={(e) => setStartDay(e.target.value)} hint="1–28. Усі періоди перебудуються під нове правило, виплати й додаткові години перенесуться">
            {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
              <option key={d}>{d}</option>
            ))}
          </Select>
          <Select label="День виплати" value={paymentDay} onChange={(e) => setPaymentDay(e.target.value)} hint="Якщо днів у місяці менше — останній день">
            {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
              <option key={d}>{d}</option>
            ))}
          </Select>
        </div>
        <div className="rounded-md bg-surface-2 px-4 py-3 text-[13px] text-muted">
          Поточний період за цим правилом: <span className="text-fg">{formatPeriod(example.start, example.end)}</span>, виплата{' '}
          <span className="text-fg">{formatDate(paymentDateFor(example, pd))}</span>. День {sd} належить новому періоду.
        </div>
        {settings && (sd !== settings.period_start_day || pd !== settings.payment_day) && (
          <p className="rounded-md border border-warning/30 bg-warning-soft px-4 py-3 text-[13px]">
            Зміна правила періоду не змінює закриті періоди. Відкриті періоди без виплат буде перебудовано за новим правилом.
          </p>
        )}
        <div>
          <Button type="submit" loading={saving}>
            Зберегти
          </Button>
        </div>
      </form>
    </Card>
  )
}

function ProfileSettings() {
  const { profile } = useData()
  return <ProfileForm key={profile?.full_name ?? ''} initial={profile?.full_name ?? ''} />
}

function ProfileForm({ initial }: { initial: string }) {
  const { saveProfile } = useData()
  const { user } = useAuth()
  const toast = useToast()
  const [name, setName] = useState(initial)
  const [saving, setSaving] = useState(false)

  return (
    <Card>
      <CardHeader title="Профіль" />
      <form
        className="grid gap-4 p-5"
        onSubmit={async (e) => {
          e.preventDefault()
          setSaving(true)
          try {
            await saveProfile(name)
            toast.success('Профіль збережено')
          } catch (err) {
            toast.error((err as Error).message)
          } finally {
            setSaving(false)
          }
        }}
      >
        <Input label="Ім'я" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        {!isOffline && <Input label="Email" value={user?.email ?? ''} disabled readOnly />}
        <div>
          <Button type="submit" variant="secondary" loading={saving}>
            Зберегти профіль
          </Button>
        </div>
      </form>
    </Card>
  )
}

function ThemeSettings() {
  const { theme, setTheme } = useTheme()
  const options: Array<{ v: ThemePref; label: string; icon: typeof Sun }> = [
    { v: 'dark', label: 'Темна', icon: Moon },
    { v: 'light', label: 'Світла', icon: Sun },
    { v: 'system', label: 'Системна', icon: Monitor },
  ]
  return (
    <Card>
      <CardHeader title="Тема" />
      <div className="grid grid-cols-3 gap-2 p-5" role="radiogroup" aria-label="Тема оформлення">
        {options.map((o) => (
          <button
            key={o.v}
            role="radio"
            aria-checked={theme === o.v}
            onClick={() => setTheme(o.v)}
            className={cn(
              'flex h-20 flex-col items-center justify-center gap-2 rounded-xl border text-[13px] font-medium transition-colors',
              theme === o.v ? 'border-accent bg-accent-soft text-fg' : 'border-line bg-surface-2 text-muted hover:text-fg',
            )}
          >
            <o.icon className="size-5" />
            {o.label}
          </button>
        ))}
      </div>
    </Card>
  )
}

function ExportSettings() {
  const { entries, objects, periods, payments, rateSource, today } = useData()
  const stamp = today
  const items = [
    { label: 'Усі записи годин', file: `zapysy-hodyn_${stamp}.csv`, make: () => entriesCsv(entries, objects), n: entries.length },
    { label: 'Звіт по місяцях', file: `misiachnyi-zvit_${stamp}.csv`, make: () => monthlySummaryCsv(entries, rateSource), n: entries.length },
    { label: "Статистика об'єктів", file: `obiekty_${stamp}.csv`, make: () => objectStatsCsv(entries, objects, rateSource), n: entries.length },
    { label: 'Історія зарплати', file: `zarplata_${stamp}.csv`, make: () => salaryHistoryCsv(periods), n: periods.length },
    { label: 'Історія виплат', file: `vyplaty_${stamp}.csv`, make: () => paymentsCsv(payments, periods), n: payments.length },
  ]
  return (
    <Card>
      <CardHeader title="Експорт даних" subtitle="CSV (роздільник «;», UTF-8) — відкривається в Excel, Numbers, Google Sheets" />
      <ul className="mt-3 divide-y divide-line">
        {items.map((i) => (
          <li key={i.label} className="flex items-center justify-between gap-3 px-5 py-3">
            <span className="text-sm">{i.label}</span>
            <Button variant="secondary" size="sm" disabled={!i.n} icon={<Download className="size-3.5" />} onClick={() => downloadCsv(i.file, i.make())}>
              CSV
            </Button>
          </li>
        ))}
      </ul>
      <p className="px-5 pt-1 pb-5 text-xs text-faint">
        {isOffline ? 'Дані зберігаються тільки на цьому телефоні, без інтернету.' : 'Дані зберігаються в базі Supabase.'} Повну копію всіх даних можна зберегти нижче, у «Резервна копія».
      </p>
    </Card>
  )
}

function BackupSettings() {
  const { user } = useAuth()
  const { reload } = useData()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState<Backup | null>(null)
  const save = async () => {
    if (!user) return
    setBusy(true)
    try {
      const b = await exportBackup(user.id)
      await saveTextFile(`worktime-kopiia_${b.exported_at.slice(0, 10)}.json`, JSON.stringify(b), 'application/json')
      const n = backupSummary(b)
      toast.success(`Копію збережено: ${n.entries} записів годин, ${n.periods} періодів, ${n.payments} виплат`)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const pick = async (file: File | undefined) => {
    if (!file) return
    try {
      setPending(parseBackup(await file.text()))
    } catch (e) {
      toast.error((e as Error).message)
    }
  }
  const n = pending ? backupSummary(pending) : null
  return (
    <Card>
      <CardHeader
        title="Резервна копія"
        subtitle={
          isOffline
            ? 'Усі дані одним файлом. Зберігайте копію регулярно: якщо телефон загубиться або застосунок видалити, дані можна повернути тільки з неї'
            : 'Усі дані одним файлом. Ним же можна перенести дані в Android-застосунок і назад'
        }
      />
      <div className="flex flex-wrap gap-2 p-5">
        <Button variant="secondary" loading={busy} icon={<Download className="size-4" />} onClick={save}>
          Зберегти копію
        </Button>
        <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-line bg-surface-2 px-3.5 py-2 text-sm font-medium hover:bg-surface-3">
          <Upload className="size-4" />
          Відновити з копії
          <input
            type="file"
            accept="application/json,.json"
            className="sr-only"
            onChange={(e) => {
              void pick(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </label>
      </div>
      <ConfirmDialog
        open={!!pending}
        title="Відновити дані з копії?"
        confirmLabel="Відновити"
        message={
          n && pending
            ? `Копія від ${formatDate(pending.exported_at.slice(0, 10))}: ${n.objects} об'єктів, ${n.entries} записів годин, ${n.periods} періодів, ${n.payments} виплат, ${n.withdrawals} знять з фонду. Усі поточні дані ${isOffline ? 'на цьому телефоні' : 'в цьому акаунті'} буде замінено даними з копії.`
            : ''
        }
        onClose={() => setPending(null)}
        onConfirm={async () => {
          if (!pending || !user) return
          try {
            await localWrite(async () => {
              await restoreBackup(user.id, pending)
              await reload()
            })
            toast.success('Дані відновлено з копії')
          } catch (e) {
            toast.error((e as Error).message)
          }
          setPending(null)
        }}
      />
    </Card>
  )
}

function AccountSettings() {
  const { signOut, updatePassword } = useAuth()
  const toast = useToast()
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [err, setErr] = useState<string>()
  const [saving, setSaving] = useState(false)
  return (
    <Card>
      <CardHeader title="Обліковий запис" />
      <form
        className="grid gap-4 p-5"
        onSubmit={async (e) => {
          e.preventDefault()
          if (pw.length < 8) return setErr('Мінімум 8 символів')
          if (pw !== pw2) return setErr('Паролі не збігаються')
          setErr(undefined)
          setSaving(true)
          try {
            await updatePassword(pw)
            setPw('')
            setPw2('')
            toast.success('Пароль змінено')
          } catch (e2) {
            toast.error((e2 as Error).message)
          } finally {
            setSaving(false)
          }
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <PasswordInput label="Новий пароль" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} error={err} />
          <PasswordInput label="Повторіть пароль" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="secondary" loading={saving} icon={<KeyRound className="size-4" />} disabled={!pw}>
            Змінити пароль
          </Button>
          <Button
            variant="ghost"
            className="text-danger hover:text-danger"
            icon={<LogOut className="size-4" />}
            onClick={async () => {
              try {
                await signOut()
              } catch (e) {
                toast.error((e as Error).message)
              }
            }}
          >
            Вийти з акаунта
          </Button>
        </div>
      </form>
    </Card>
  )
}
