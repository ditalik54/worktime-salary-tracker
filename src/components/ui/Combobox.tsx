import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Check, ChevronDown, Search } from 'lucide-react'
import { cn } from './cn'

export interface ComboOption {
  value: string
  label: string
  /** extra text matched by the search, e.g. ISO code or English name */
  keywords?: string
  leading?: ReactNode
  trailing?: ReactNode
  group?: string
}

interface ComboboxProps {
  label: string
  value: string
  options: ComboOption[]
  onChange(value: string): void
  hint?: ReactNode
  placeholder?: string
  searchPlaceholder?: string
  id?: string
}

/** Searchable single-select (button + filter input + listbox). Works with keyboard, mouse and touch. */
export function Combobox({ label, value, options, onChange, hint, placeholder = 'Оберіть…', searchPlaceholder = 'Пошук…', id }: ComboboxProps) {
  const auto = useId()
  const fid = id ?? auto
  const listId = `${fid}-list`
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const root = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const selected = options.find((o) => o.value === value)

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('uk')
    if (!q) return options
    return options.filter((o) => `${o.label} ${o.value} ${o.keywords ?? ''}`.toLocaleLowerCase('uk').includes(q))
  }, [options, query])

  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent | TouchEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('touchstart', onDoc)
    search.current?.focus()
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('touchstart', onDoc)
    }
  }, [open])

  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const openList = () => {
    setQuery('')
    setActive(Math.max(0, options.findIndex((o) => o.value === value)))
    setOpen(true)
  }
  const choose = (o: ComboOption | undefined) => {
    if (!o) return
    onChange(o.value)
    setOpen(false)
  }
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((i) => Math.min(filtered.length - 1, i + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => Math.max(0, i - 1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      choose(filtered[active])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      setOpen(false)
    }
  }

  return (
    <div className="flex flex-col gap-1.5" ref={root}>
      <label htmlFor={fid} className="text-[13px] font-medium text-muted">
        {label}
      </label>
      <div className="relative">
        <button
          id={fid}
          type="button"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-haspopup="listbox"
          onClick={() => (open ? setOpen(false) : openList())}
          onKeyDown={(e) => {
            if (!open && (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault()
              openList()
            }
          }}
          className="flex h-10 w-full items-center gap-2 rounded-md border border-line-strong bg-surface-2 px-3 text-left text-[15px] text-fg outline-none hover:border-[color:var(--faint)] focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent-soft sm:text-sm"
        >
          {selected?.leading && <span className="shrink-0">{selected.leading}</span>}
          <span className={cn('min-w-0 flex-1 truncate', !selected && 'text-faint')}>{selected?.label ?? placeholder}</span>
          {selected?.trailing && <span className="shrink-0 text-xs text-faint">{selected.trailing}</span>}
          <ChevronDown className="size-4 shrink-0 text-faint" />
        </button>
        {open && (
          <div className="animate-fade-in absolute inset-x-0 top-full z-40 mt-1 overflow-hidden rounded-md border border-line-strong bg-surface shadow-pop">
            <div className="flex items-center gap-2 border-b border-line px-3">
              <Search className="size-4 shrink-0 text-faint" />
              <input
                ref={search}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  setActive(0)
                }}
                onKeyDown={onKey}
                placeholder={searchPlaceholder}
                aria-label={`${label}: пошук`}
                aria-controls={listId}
                aria-activedescendant={filtered[active] ? `${fid}-opt-${active}` : undefined}
                className="h-10 w-full bg-transparent text-[15px] outline-none placeholder:text-faint sm:text-sm"
              />
            </div>
            <ul ref={list} id={listId} role="listbox" aria-label={label} className="max-h-64 overflow-y-auto py-1">
              {filtered.length === 0 && <li className="px-3 py-2.5 text-sm text-faint">Нічого не знайдено</li>}
              {filtered.map((o, i) => {
                const header = o.group && (i === 0 || filtered[i - 1].group !== o.group) ? o.group : null
                return (
                  <li key={o.value} role="presentation">
                    {header && <p className="px-3 pt-2 pb-1 text-[11px] font-medium tracking-[0.06em] text-faint uppercase">{header}</p>}
                    <div
                      id={`${fid}-opt-${i}`}
                      data-index={i}
                      role="option"
                      aria-selected={o.value === value}
                      onMouseEnter={() => setActive(i)}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => choose(o)}
                      className={cn('flex cursor-pointer items-center gap-2 px-3 py-2 text-sm', i === active && 'bg-surface-2')}
                    >
                      {o.leading && <span className="shrink-0">{o.leading}</span>}
                      <span className="min-w-0 flex-1 truncate">{o.label}</span>
                      {o.trailing && <span className="shrink-0 text-xs text-faint">{o.trailing}</span>}
                      {o.value === value && <Check className="size-4 shrink-0 text-accent" />}
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>
        )}
      </div>
      {hint && <div className="text-xs text-faint">{hint}</div>}
    </div>
  )
}
