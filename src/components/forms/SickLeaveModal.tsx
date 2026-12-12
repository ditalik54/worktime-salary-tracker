import { useMemo, useRef, useState, type FormEvent } from 'react'
import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'
import { Checkbox, Input, Textarea } from '../ui/Field'
import { useData } from '../../context/DataContext'
import { useToast } from '../../context/ToastContext'
import { parseMoney } from '../../lib/validation'
import { isValidISODate } from '../../lib/dates'
import { formatCents, formatDate, pluralUk } from '../../lib/format'
import { MAX_SICK_DAYS, sickDates } from '../../lib/sick'

interface Props {
  open: boolean
  onClose(): void
}

export function SickLeaveModal(props: Props) {
  return props.open ? <SickLeaveForm {...props} /> : null
}

function SickLeaveForm({ open, onClose }: Props) {
  const { today, currency, sickDays, entries, saveSickDays } = useData()
  const toast = useToast()
  const [from, setFrom] = useState(today)
  const [to, setTo] = useState(today)
  const [amount, setAmount] = useState(() => (sickDays[0] ? String(Number(sickDays[0].amount)) : ''))
  const [skipWeekends, setSkipWeekends] = useState(false)
  const [comment, setComment] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const inFlight = useRef(false)

  const dates = useMemo(() => sickDates(from, to, skipWeekends), [from, to, skipWeekends])
  const value = parseMoney(amount)
  const totalCents = value !== null ? Math.round(value * 100) * dates.length : 0
  const already = useMemo(() => {
    const set = new Set(dates)
    return sickDays.filter((s) => set.has(s.sick_date)).length
  }, [dates, sickDays])
  const worked = useMemo(() => {
    const set = new Set(dates)
    return new Set(entries.filter((e) => set.has(e.work_date)).map((e) => e.work_date)).size
  }, [dates, entries])
  const suffix = currency === 'PLN' ? 'zł' : currency

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (inFlight.current) return
    const errs: Record<string, string> = {}
    if (!isValidISODate(from)) errs.from = 'Вкажіть першу дату'
    if (!isValidISODate(to)) errs.to = 'Вкажіть останню дату'
    else if (isValidISODate(from) && to < from) errs.to = 'Остання дата не може бути раніше першої'
    else if (dates.length > MAX_SICK_DAYS) errs.to = `Не більше ${MAX_SICK_DAYS} днів за раз`
    else if (!dates.length && isValidISODate(from)) errs.to = 'У цьому проміжку немає днів'
    if (value === null || value <= 0) errs.amount = 'Введіть суму за день, напр. 250 або 250.50'
    setErrors(errs)
    if (Object.keys(errs).length || value === null) return
    inFlight.current = true
    setSaving(true)
    try {
      await saveSickDays(dates.map((d) => ({ sick_date: d, amount: value, comment: comment.trim() || null })))
      toast.success(`Лікарняний записано: ${dates.length} ${pluralUk(dates.length, 'день', 'дні', 'днів')}`)
      onClose()
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      inFlight.current = false
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={saving}
      title="Лікарняний"
      description="Дні на лікарняному і скільки грошей записати за кожен день"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Скасувати
          </Button>
          <Button type="submit" form="sick-form" loading={saving}>
            Записати
          </Button>
        </>
      }
    >
      <form id="sick-form" onSubmit={submit} className="grid gap-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="З дати" type="date" required value={from} onChange={(e) => { setFrom(e.target.value); if (to < e.target.value) setTo(e.target.value) }} error={errors.from} />
          <Input label="По дату (включно)" type="date" required value={to} min={from} onChange={(e) => setTo(e.target.value)} error={errors.to} />
        </div>
        <Input
          label="Сума за один день"
          inputMode="decimal"
          required
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          error={errors.amount}
          suffix={suffix}
          hint="Сума додається до виплати за період як є, без податку: вписуйте, скільки отримуєте за день."
          data-autofocus
        />
        <Checkbox label="Без суботи й неділі" checked={skipWeekends} onChange={(e) => setSkipWeekends(e.target.checked)} />
        <Textarea label="Коментар (необов'язково)" rows={2} value={comment} maxLength={500} onChange={(e) => setComment(e.target.value)} />
        {dates.length > 0 && dates.length <= MAX_SICK_DAYS && (
          <div className="grid gap-1 rounded-xl bg-surface-2 px-3.5 py-2.5 text-[13px]">
            <div className="flex items-center justify-between gap-3">
              <span className="text-muted">
                {dates.length} {pluralUk(dates.length, 'день', 'дні', 'днів')} · {formatDate(dates[0])} – {formatDate(dates[dates.length - 1])}
              </span>
              <span className="tabular font-semibold">{formatCents(totalCents, currency)}</span>
            </div>
            {already > 0 && <p className="text-xs text-muted">{already} {pluralUk(already, 'день уже записаний', 'дні вже записані', 'днів уже записані')} як лікарняний: сума за них зміниться на нову.</p>}
            {worked > 0 && <p className="text-xs text-warning">У {worked} {pluralUk(worked, 'день', 'дні', 'днів')} з цих є робочі години: вони теж лишаться в розрахунку.</p>}
          </div>
        )}
      </form>
    </Modal>
  )
}
