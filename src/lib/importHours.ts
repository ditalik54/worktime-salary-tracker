import { isValidISODate, toISO, type ISODate } from './dates'

/**
 * Hours from a screenshot or pasted notes, one line per day, e.g.
 *   "10.11.26. 11 Tim 7430 Lagmanen"   "1.12.26 12 tim 7430 Lagmanen"   "05.12 8 год Склад"
 * or written out with a month name and a time range (notes app), e.g.
 *   "2 листопада з 13:30 по 01:30 = 12 год"   "25 листопада 08:30 по 01:00 = 16,5 год"
 * Lines that do not start with a date (headers, status bar text from OCR) are ignored.
 * A header like "Листопад 2026" sets the year for the lines below it.
 */
export interface ParsedLine {
  line: number
  raw: string
  date: ISODate | null
  hours: number | null
  /** object as written (may be empty) */
  object: string
  error?: string
}

const LINE =
  /^\s*(\d{1,2})[./-](\d{1,2})(?:[./-](\d{2,4}))?\.?\s+(\d{1,2}(?:[.,]\d{1,2})?)\s*(?:tim(?:mar)?|t|h|hrs?|godz(?:in)?|год(?:ин[аи]?)?|ч)?\.?(?=\s|$|[-–—:,])\s*[-–—:,]?\s*(.*?)\s*$/i

export function parseHoursText(text: string, today: ISODate): ParsedLine[] {
  const out: ParsedLine[] = []
  let headerYear: number | null = null
  text.split(/\r?\n/).forEach((raw, i) => {
    const m = LINE.exec(raw)
    if (!m) {
      const w = parseWordyLine(raw)
      if (w?.kind === 'header') headerYear = w.year
      else if (w?.kind === 'day') {
        const year = w.year ?? headerYear ?? Number(today.slice(0, 4))
        out.push(check({ line: i + 1, raw: raw.trim(), date: dateOf(year, w.month, w.day), hours: w.hours, object: w.object }))
      }
      return
    }
    const [, d, mo, y, h, obj] = m
    let year = y ? Number(y) : Number(today.slice(0, 4))
    if (year < 100) year += 2000
    const hours = Number(h.replace(',', '.'))
    out.push(check({ line: i + 1, raw: raw.trim(), date: dateOf(year, Number(mo), Number(d)), hours: Number.isFinite(hours) ? hours : null, object: (obj ?? '').trim() }))
  })
  return out
}

function dateOf(year: number, month: number, day: number): ISODate | null {
  const iso = month >= 1 && month <= 12 && day >= 1 && day <= 31 ? toISO(year, month, day) : ''
  return iso && isValidISODate(iso) ? iso : null
}

function check(p: ParsedLine): ParsedLine {
  if (!p.date) p.error = 'Неправильна дата'
  else if (!p.hours || p.hours <= 0 || p.hours > 24) p.error = 'Години мають бути від 0 до 24'
  return p
}

// month by the start of its name (Ukrainian in any case form, English, Swedish, Polish);
// longer stems first so "лип" (July) does not catch "листопада" (November)
const MONTH_STEMS: Array<[string, number]> = (
  [
    ['січ', 1], ['лют', 2], ['берез', 3], ['квіт', 4], ['трав', 5], ['черв', 6], ['лист', 11], ['лип', 7], ['серп', 8], ['верес', 9], ['жовт', 10], ['груд', 12],
    ['jan', 1], ['feb', 2], ['mar', 3], ['apr', 4], ['may', 5], ['maj', 5], ['jun', 6], ['jul', 7], ['aug', 8], ['sep', 9], ['oct', 10], ['okt', 10], ['nov', 11], ['dec', 12],
    ['sty', 1], ['lut', 2], ['kwi', 4], ['cze', 6], ['lip', 7], ['sie', 8], ['wrz', 9], ['paź', 10], ['paz', 10], ['lis', 11], ['gru', 12],
  ] as Array<[string, number]>
).sort((a, b) => b[0].length - a[0].length)

function monthOf(word: string): number | null {
  const w = word.toLowerCase()
  return MONTH_STEMS.find(([stem]) => w.startsWith(stem))?.[1] ?? null
}

// OCR reads a 3 as the Cyrillic letter "З" and a 0 as "О"/"O"
const ocrDigits = (s: string) => s.replace(/[Зз]/g, '3').replace(/[ОоOo]/g, '0')

const WORDY_DAY = /^\s*([\dЗзОоOo]{1,2})\s+([\p{L}]{3,})\.?(?:\s+(\d{4}))?(.*)$/u
const WORDY_HEADER = /^\s*([\p{L}]{3,})\s+(\d{4})\s*$/u
const TIME_RANGE = /(\d{1,2})[:.](\d{2})\D{1,8}?(\d{1,2})[:.](\d{2})/
const EXPLICIT = /=\s*(\d{1,2}(?:[.,]\d{1,2})?)\s*(.*)$/
const UNIT_WORD = /^(?:г\S*|r[oо]\S*|h|hrs?|t|tim\S*|godz\S*|ч\S*)(?:\s+|$)/i

type Wordy = { kind: 'header'; year: number } | { kind: 'day'; day: number; month: number; year: number | null; hours: number | null; object: string }

function parseWordyLine(raw: string): Wordy | null {
  const header = WORDY_HEADER.exec(raw)
  if (header && monthOf(header[1])) return { kind: 'header', year: Number(header[2]) }
  const m = WORDY_DAY.exec(raw)
  if (!m) return null
  const month = monthOf(m[2])
  const day = Number(ocrDigits(m[1]))
  if (!month || !Number.isInteger(day)) return null
  const rest = m[4] ?? ''
  // hours from the time range (overnight shifts wrap past midnight); the written "= N" is used
  // only without times, because OCR often misreads a digit there ("13,5" -> "13,6")
  let hours: number | null = null
  const t = TIME_RANGE.exec(rest)
  if (t) {
    const start = Number(t[1]) * 60 + Number(t[2])
    let end = Number(t[3]) * 60 + Number(t[4])
    if (end <= start) end += 24 * 60
    if (Number(t[1]) < 24 && Number(t[3]) < 24 && Number(t[2]) < 60 && Number(t[4]) < 60) hours = Math.round(((end - start) / 60) * 100) / 100
  }
  const e = EXPLICIT.exec(rest)
  if (hours === null && e) hours = Number(e[1].replace(',', '.'))
  const object = e ? e[2].replace(UNIT_WORD, '').trim() : ''
  // a day word without times or "= N" is ordinary text ("10 Martin ..."), not an entry
  if (!t && !e) return null
  return { kind: 'day', day, month, year: m[3] ? Number(m[3]) : null, hours, object }
}

/** lower case, no diacritics (ä -> a), single spaces, no punctuation */
export function normName(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

const tokens = (s: string) => (s ? normName(s).split(' ') : [])
const isPrefix = (a: string[], b: string[]) => a.length > 0 && a.length <= b.length && a.every((t, i) => b[i] === t)

export type ObjectRef = { kind: 'existing'; id: string } | { kind: 'new'; name: string } | { kind: 'none' }

/**
 * Which object each written name means:
 * - an existing object with the same name (case, diacritics and punctuation ignored),
 *   or whose name starts the written one / is started by it ("7430 Lagmanen 230" -> "7430 Lagmanen"),
 *   or with the same site number at the start ("7422 ...");
 * - otherwise a new object; written names that only add words to a shorter one are merged into it.
 */
export function resolveObjectNames(names: string[], objects: Array<{ id: string; name: string; status?: string }>): Map<string, ObjectRef> {
  const result = new Map<string, ObjectRef>()
  const written = [...new Set(names.map((n) => n.trim()).filter(Boolean))]
  const matchExisting = (name: string) => {
    const t = tokens(name)
    const active = [...objects].sort((a, b) => (a.status === 'archived' ? 1 : 0) - (b.status === 'archived' ? 1 : 0))
    return (
      active.find((o) => normName(o.name) === normName(name)) ??
      active.filter((o) => isPrefix(tokens(o.name), t)).sort((a, b) => tokens(b.name).length - tokens(a.name).length)[0] ??
      active.find((o) => isPrefix(t, tokens(o.name))) ??
      (/^\d{3,}$/.test(t[0] ?? '') ? active.find((o) => tokens(o.name)[0] === t[0]) : undefined)
    )
  }
  // shortest written form that the others extend
  const canonical = (name: string) => {
    const t = tokens(name)
    const shorter = written.filter((w) => isPrefix(tokens(w), t)).sort((a, b) => tokens(a).length - tokens(b).length)
    return shorter[0] ?? name
  }
  for (const name of written) {
    const ex = matchExisting(name) ?? matchExisting(canonical(name))
    result.set(name, ex ? { kind: 'existing', id: ex.id } : { kind: 'new', name: canonical(name) })
  }
  return result
}
