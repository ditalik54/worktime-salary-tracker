import { parseISO } from './dates'
import { fromScaled, toScaled } from './money'
import type { Numeric } from '../types/db'

const MONTHS_NOM = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень']
const MONTHS_SHORT = ['січ', 'лют', 'бер', 'кві', 'тра', 'чер', 'лип', 'сер', 'вер', 'жов', 'лис', 'гру']

const CURRENCY_SYMBOL: Record<string, string> = { PLN: 'zł', EUR: '€', USD: '$', UAH: '₴', GBP: '£', CZK: 'Kč' }

export const SUPPORTED_CURRENCIES = ['PLN', 'EUR', 'USD', 'UAH', 'GBP', 'CZK']

function group(intStr: string): string {
  return intStr.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
}

/** Format integer cents: 123456 -> "1 234,56 zł" */
export function formatCents(cents: number, currency = 'PLN'): string {
  const neg = cents < 0
  const abs = Math.abs(cents)
  const int = group(String(Math.floor(abs / 100)))
  const frac = String(abs % 100).padStart(2, '0')
  const sym = CURRENCY_SYMBOL[currency] ?? currency
  return `${neg ? '−' : ''}${int},${frac} ${sym}`
}

export function formatMoney(value: Numeric, currency = 'PLN'): string {
  return formatCents(toScaled(value), currency)
}

/** Hours in hundredths -> "7,5 год" */
export function formatHoursH(hoursH: number, withUnit = true): string {
  const n = fromScaled(hoursH)
  const s = n.toLocaleString('uk-UA', { maximumFractionDigits: 2 })
  return withUnit ? `${s} год` : s
}

export function formatHours(value: Numeric, withUnit = true): string {
  return formatHoursH(toScaled(value), withUnit)
}

/** "2027-01-12" -> "12.01.2027" */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  const { year, month, day } = parseISO(iso.slice(0, 10))
  return `${String(day).padStart(2, '0')}.${String(month).padStart(2, '0')}.${year}`
}

export function formatDateTime(ts: string): string {
  const d = new Date(ts)
  return d.toLocaleString('uk-UA', { dateStyle: 'short', timeStyle: 'short' })
}

export function formatPeriod(start: string, end: string): string {
  return `${formatDate(start)} — ${formatDate(end)}`
}

/** "2027-01" -> "Січень 2027" */
export function formatMonthKey(key: string): string {
  const [y, m] = key.split('-').map(Number)
  return `${MONTHS_NOM[m - 1]} ${y}`
}

export function formatMonthShort(key: string): string {
  const [y, m] = key.split('-').map(Number)
  return `${MONTHS_SHORT[m - 1]} ${String(y).slice(2)}`
}

export function weekdayShort(iso: string): string {
  const { year, month, day } = parseISO(iso)
  return ['нд', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'][new Date(Date.UTC(year, month - 1, day)).getUTCDay()]
}

export function pluralUk(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10
  const mod100 = n % 100
  if (mod10 === 1 && mod100 !== 11) return one
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few
  return many
}
