import { useRef, useState, type FormEvent } from 'react'
import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'
import { Input, Select, Textarea } from '../ui/Field'
import { useData } from '../../context/DataContext'
import { useToast } from '../../context/ToastContext'
import { parseMoney } from '../../lib/validation'
import { isValidISODate } from '../../lib/dates'
import { formatCents, formatPeriod } from '../../lib/format'
import { toScaled } from '../../lib/money'
import { payoutCents } from '../../lib/selectors'
import { PAYMENT_TYPE_LABEL } from '../../lib/payments'
import type { PayPeriod, PaymentType, SalaryPayment } from '../../types/db'

interface Props {
  open: boolean
  onClose(): void
  period: PayPeriod | null
  payment?: SalaryPayment | null
  /** pre-fill for "mark as paid" */
  preset?: { type: PaymentType; amountCents?: number }
}

export function PaymentFormModal(props: Props) {
  return props.open ? <PaymentForm {...props} /> : null
}

function PaymentForm({ open, onClose, period, payment, preset }: Props) {
  const { addPayment, editPayment, today, periods, currency } = useData()
  const toast = useToast()
  const [periodId, setPeriodId] = useState(payment?.pay_period_id ?? period?.id ?? periods[0]?.id ?? '')
  const [amount, setAmount] = useState(payment ? String(Number(payment.amount)) : preset?.amountCents ? (preset.amountCents / 100).toFixed(2) : '')
  const [date, setDate] = useState(payment?.payment_date ?? today)
  const [type, setType] = useState<PaymentType>(payment?.payment_type ?? preset?.type ?? 'advance')
  const [comment, setComment] = useState(payment?.comment ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const inFlight = useRef(false)


  const selected = periods.find((p) => p.id === periodId) ?? period
  const remaining = selected ? Math.max(0, payoutCents(selected) - toScaled(selected.paid_amount) + (payment ? toScaled(payment.amount) : 0)) : 0

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (inFlight.current) return
    const errs: Record<string, string> = {}
    const value = parseMoney(amount)
    if (value === null || value <= 0) errs.amount = 'Введіть суму більшу за нуль, напр. 1500 або 1500.50'
    if (!date || !isValidISODate(date)) errs.date = 'Вкажіть дату виплати'
    if (!periodId) errs.period = 'Оберіть період'
    setErrors(errs)
    if (Object.keys(errs).length || value === null) return
    inFlight.current = true
    setSaving(true)
    try {
      const input = { amount: value, payment_date: date, payment_type: type, comment: comment.trim() || null }
      if (payment) await editPayment(payment.id, input)
      else await addPayment({ ...input, pay_period_id: periodId })
      toast.success(payment ? 'Виплату оновлено' : 'Виплату збережено')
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
      title={payment ? 'Редагувати виплату' : 'Записати виплату'}
      description="Фактично отримані гроші — окремо від розрахункової зарплати"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Скасувати
          </Button>
          <Button type="submit" form="payment-form" loading={saving}>
            Зберегти
          </Button>
        </>
      }
    >
      <form id="payment-form" onSubmit={submit} className="grid gap-4" noValidate>
        <Select label="Розрахунковий період" value={periodId} onChange={(e) => setPeriodId(e.target.value)} disabled={!!payment} error={errors.period} required>
          {periods.map((p) => (
            <option key={p.id} value={p.id}>
              {formatPeriod(p.period_start, p.period_end)}
            </option>
          ))}
        </Select>
        {selected && (
          <div className="flex items-center justify-between rounded-xl bg-surface-2 px-3.5 py-2.5 text-[13px]">
            <span className="text-muted">Залишок до виплати</span>
            <button type="button" className="tabular font-semibold text-accent hover:underline" onClick={() => setAmount((remaining / 100).toFixed(2))}>
              {formatCents(remaining, currency)}
            </button>
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Сума" inputMode="decimal" required value={amount} onChange={(e) => setAmount(e.target.value)} error={errors.amount} suffix={currency === 'PLN' ? 'zł' : currency} data-autofocus />
          <Input label="Дата отримання" type="date" required value={date} onChange={(e) => setDate(e.target.value)} error={errors.date} />
        </div>
        <Select label="Тип" value={type} onChange={(e) => setType(e.target.value as PaymentType)}>
          {(Object.keys(PAYMENT_TYPE_LABEL) as PaymentType[]).map((t) => (
            <option key={t} value={t}>
              {PAYMENT_TYPE_LABEL[t]}
            </option>
          ))}
        </Select>
        <Textarea label="Коментар (необов'язково)" rows={2} value={comment} maxLength={1000} onChange={(e) => setComment(e.target.value)} />
      </form>
    </Modal>
  )
}
