import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { daysInMonth, parseISO, shiftMonth, toISO, type ISODate } from '../../lib/dates'
import { formatDate } from '../../lib/format'
import { cn } from './cn'

const WEEK = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд']
const MONTHS = ['січень', 'лютий', 'березень', 'квітень', 'травень', 'червень', 'липень', 'серпень', 'вересень', 'жовтень', 'листопад', 'грудень']

interface Props {
  label: string
  value: ISODate
  onChange(v: ISODate): void
  /** days that already have hours: shown grey, with the title as a tooltip */
  marked: Map<ISODate, string>
  today: ISODate
  error?: string
  hint?: ReactNode
  required?: boolean
}

/** Date field with a month calendar in which days that already hold hours are marked. */
export function DatePicker({ label, value, onChange, marked, today, error, hint, required }: Props) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const base = parseISO(value || today)
  const [view, setView] = useState({ year: base.year, month: base.month })
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false)
    }
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc, true)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', esc, true)
    }
  }, [open])

  const toggle = () => {
    if (!open) {
      const b = parseISO(value || today)
      setView({ year: b.year, month: b.month })
    }
    setOpen(!open)
  }
  const pick = (d: ISODate) => {
    onChange(d)
    setOpen(false)
  }

  const first = toISO(view.year, view.month, 1)
  const lead = (new Date(first + 'T12:00:00Z').getUTCDay() + 6) % 7
  const n = daysInMonth(view.year, view.month)
  const cells: Array<ISODate | null> = [...Array(lead).fill(null), ...Array.from({ length: n }, (_, i) => toISO(view.year, view.month, i + 1))]
  const go = (k: number) => setView(shiftMonth(view.year, view.month, k))

  return (
    <div className="relative flex flex-col gap-1.5" ref={box}>
      <label htmlFor={id} className="text-[13px] font-medium text-muted">
        {label}
        {required && <span className="ml-0.5 text-accent">*</span>}
      </label>
      <button
        id={id}
        type="button"
        onClick={toggle}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-invalid={error ? true : undefined}
        className={cn(
          'flex h-10 w-full items-center justify-between rounded-md border bg-surface-2 px-3 text-left text-[15px] text-fg outline-none transition-colors sm:text-sm',
          'border-line-strong hover:border-[color:var(--faint)] focus:border-accent focus:ring-2 focus:ring-accent-soft',
          error && 'border-danger',
        )}
      >
        <span>{value ? formatDate(value) : 'Виберіть дату'}</span>
        <CalendarDays className="size-4 text-muted" />
      </button>
      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-faint">{hint}</p>
      ) : null}

      {open && (
        <div role="dialog" aria-label="Календар" className="absolute top-full left-0 z-30 mt-1 w-72 rounded-lg border border-line bg-surface p-3 shadow-card">
          <div className="mb-2 flex items-center justify-between">
            <button type="button" onClick={() => go(-1)} aria-label="Попередній місяць" className="rounded p-1 text-muted hover:bg-surface-2 hover:text-fg">
              <ChevronLeft className="size-4" />
            </button>
            <span className="text-sm font-semibold">
              {MONTHS[view.month - 1]} {view.year}
            </span>
            <button type="button" onClick={() => go(1)} aria-label="Наступний місяць" className="rounded p-1 text-muted hover:bg-surface-2 hover:text-fg">
              <ChevronRight className="size-4" />
            </button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-xs">
            {WEEK.map((w) => (
              <span key={w} className="py-1 text-faint">
                {w}
              </span>
            ))}
            {cells.map((d, i) =>
              d ? (
                <button
                  key={d}
                  type="button"
                  onClick={() => pick(d)}
                  title={marked.get(d)}
                  aria-label={`${formatDate(d)}${marked.has(d) ? `, записано: ${marked.get(d)}` : ''}`}
                  aria-pressed={d === value}
                  data-marked={marked.has(d) || undefined}
                  className={cn(
                    'h-8 rounded-md text-sm transition-colors',
                    marked.has(d) ? 'bg-[color:var(--faint)]/35 text-fg hover:bg-[color:var(--faint)]/55' : 'hover:bg-surface-2',
                    d === today && 'ring-1 ring-line-strong',
                    d === value && 'bg-accent text-accent-fg hover:bg-accent',
                  )}
                >
                  {Number(d.slice(8, 10))}
                </button>
              ) : (
                <span key={`e${i}`} />
              ),
            )}
          </div>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 text-faint">
              <span className="inline-block size-3 rounded-sm bg-[color:var(--faint)]/35" /> є години
            </span>
            <button type="button" onClick={() => pick(today)} className="text-accent hover:underline">
              Сьогодні
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
