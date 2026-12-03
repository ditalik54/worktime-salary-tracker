import { isValidISODate } from './dates'
import { toScaled } from './money'

export interface EntryFormValues {
  work_date: string
  work_object_id: string
  hours: string
  comment: string
}

export type FieldErrors<T> = Partial<Record<keyof T, string>>

const DECIMAL_RE = /^\d+([.,]\d{1,2})?$/

export function parseHours(raw: string): number | null {
  const v = raw.trim()
  if (!DECIMAL_RE.test(v)) return null
  return toScaled(v) / 100
}

export function validateEntry(values: EntryFormValues): { errors: FieldErrors<EntryFormValues>; hours: number | null } {
  const errors: FieldErrors<EntryFormValues> = {}
  if (!values.work_date) errors.work_date = 'Оберіть дату'
  else if (!isValidISODate(values.work_date)) errors.work_date = 'Некоректна дата'

  if (!values.work_object_id) errors.work_object_id = "Оберіть об'єкт"

  let hours: number | null = null
  if (!values.hours.trim()) errors.hours = 'Вкажіть кількість годин'
  else {
    hours = parseHours(values.hours)
    if (hours === null) errors.hours = 'Введіть число, наприклад 8 або 7.5 (до 2 знаків після коми)'
    else if (hours <= 0) errors.hours = 'Кількість годин має бути більшою за нуль'
    else if (hours > 24) errors.hours = 'Не більше 24 годин в одному записі'
  }
  if (values.comment.length > 1000) errors.comment = 'Коментар задовгий (макс. 1000 символів)'
  return { errors, hours: Object.keys(errors).length ? null : hours }
}

export function parseMoney(raw: string): number | null {
  const v = raw.trim()
  if (!DECIMAL_RE.test(v)) return null
  return toScaled(v) / 100
}

export function parsePercent(raw: string): number | null {
  const v = parseMoney(raw)
  if (v === null || v > 100) return null
  return v
}
