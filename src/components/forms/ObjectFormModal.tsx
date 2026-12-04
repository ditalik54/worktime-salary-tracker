import { useRef, useState, type FormEvent } from 'react'
import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'
import { Input, Textarea } from '../ui/Field'
import { useData } from '../../context/DataContext'
import { useToast } from '../../context/ToastContext'
import type { WorkObject } from '../../types/db'
import { parseMoney } from '../../lib/validation'
import { currencySymbol } from '../../lib/geo'

type Props = { open: boolean; object: WorkObject | null; onClose(): void }

export function ObjectFormModal(props: Props) {
  return props.open ? <ObjectForm {...props} /> : null
}

function ObjectForm({ open, object, onClose }: Props) {
  const { addObject, editObject, currency } = useData()
  const toast = useToast()
  const [name, setName] = useState(object?.name ?? '')
  const [address, setAddress] = useState(object?.address ?? '')
  const [description, setDescription] = useState(object?.description ?? '')
  const [rate, setRate] = useState(object?.hourly_rate != null ? String(Number(object.hourly_rate)) : '')
  const [rateError, setRateError] = useState<string>()
  const [error, setError] = useState<string>()
  const [saving, setSaving] = useState(false)
  const inFlight = useRef(false)


  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (inFlight.current) return
    if (!name.trim()) return setError("Вкажіть назву об'єкта")
    if (name.trim().length > 120) return setError('Назва задовга (макс. 120 символів)')
    const r = rate.trim() ? parseMoney(rate) : null
    if (rate.trim() && r === null) return setRateError('Введіть суму, напр. 35 або 32.50')
    inFlight.current = true
    setSaving(true)
    const input = { name: name.trim(), address: address.trim() || null, description: description.trim() || null, hourly_rate: r }
    try {
      if (object) await editObject(object.id, input)
      else await addObject(input)
      toast.success(object ? "Об'єкт оновлено" : "Об'єкт створено")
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
      title={object ? "Редагувати об'єкт" : "Новий об'єкт"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Скасувати
          </Button>
          <Button type="submit" form="object-form" loading={saving}>
            Зберегти
          </Button>
        </>
      }
    >
      <form id="object-form" onSubmit={submit} className="grid gap-4" noValidate>
        <Input label="Назва" required value={name} maxLength={120} onChange={(e) => { setName(e.target.value); setError(undefined) }} error={error} placeholder="Напр. ЖК «Сонячний»" />
        <Input label="Адреса (необов'язково)" value={address} maxLength={250} onChange={(e) => setAddress(e.target.value)} placeholder="ul. Marszałkowska 1, Warszawa" />
        <Input
          label="Власна ставка за годину (необов'язково)"
          inputMode="decimal"
          value={rate}
          onChange={(e) => { setRate(e.target.value); setRateError(undefined) }}
          error={rateError}
          suffix={currencySymbol(currency)}
          hint="Діє для нових записів цього об'єкта. Порожньо — ставка з налаштувань"
        />
        <Textarea label="Опис (необов'язково)" value={description} maxLength={2000} onChange={(e) => setDescription(e.target.value)} rows={3} />
      </form>
    </Modal>
  )
}
