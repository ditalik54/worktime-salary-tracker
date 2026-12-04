import { cn } from './cn'

interface SegmentedProps<T extends string> {
  value: T
  onChange(v: T): void
  options: Array<{ value: T; label: string }>
  className?: string
  ariaLabel?: string
}

export function Segmented<T extends string>({ value, onChange, options, className, ariaLabel }: SegmentedProps<T>) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className={cn('inline-flex rounded-md border border-line bg-surface-2 p-0.5', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'h-8 min-w-0 flex-1 truncate rounded-sm px-3 text-[13px] font-medium whitespace-nowrap transition-colors',
            value === o.value ? 'bg-surface text-fg shadow-[0_0_0_1px_var(--line-strong)]' : 'text-muted hover:text-fg',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
