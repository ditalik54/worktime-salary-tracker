import { isValidISODate, toISO, type ISODate } from './dates'

/**
 * Hours from a screenshot or pasted notes, one line per day, e.g.
 *   "10.11.26. 11 Tim 7430 Lagmanen"   "1.12.26 12 tim 7430 Lagmanen"   "05.12 8 год Склад"
 * Lines that do not start with a date (headers, status bar text from OCR) are ignored.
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
  text.split(/\r?\n/).forEach((raw, i) => {
    const m = LINE.exec(raw)
    if (!m) return
    const [, d, mo, y, h, obj] = m
    let year = y ? Number(y) : Number(today.slice(0, 4))
    if (year < 100) year += 2000
    const day = Number(d)
    const month = Number(mo)
    const iso = month >= 1 && month <= 12 && day >= 1 && day <= 31 ? toISO(year, month, day) : ''
    const date = iso && isValidISODate(iso) ? iso : null
    const hours = Number(h.replace(',', '.'))
    const p: ParsedLine = { line: i + 1, raw: raw.trim(), date, hours: Number.isFinite(hours) ? hours : null, object: (obj ?? '').trim() }
    if (!date) p.error = 'Неправильна дата'
    else if (!p.hours || p.hours <= 0 || p.hours > 24) p.error = 'Години мають бути від 0 до 24'
    out.push(p)
  })
  return out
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
