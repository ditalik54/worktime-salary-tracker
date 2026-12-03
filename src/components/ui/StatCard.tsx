import type { ReactNode } from 'react'
import { cn } from './cn'

interface StatCardProps {
  label: string
  value: ReactNode
  hint?: ReactNode
  icon?: ReactNode
  tone?: 'accent' | 'success' | 'warning' | 'neutral' | 'danger'
  className?: string
}

const tones = {
  accent: 'text-accent bg-accent-soft',
  success: 'text-success bg-success-soft',
  warning: 'text-warning bg-warning-soft',
  danger: 'text-danger bg-danger-soft',
  neutral: 'text-muted bg-surface-3',
}

export function StatCard({ label, value, hint, icon, tone = 'neutral', className }: StatCardProps) {
  return (
    <div className={cn('rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5', className)}>
      <div className="flex items-center justify-between gap-2">
        <p className="truncate text-[13px] font-medium text-muted">{label}</p>
        {icon && <span className={cn('grid size-7 shrink-0 place-items-center rounded-lg [&>svg]:size-[15px]', tones[tone])}>{icon}</span>}
      </div>
      <p className="tabular mt-3 truncate text-xl font-semibold tracking-tight sm:text-[26px]">{value}</p>
      {hint && <p className="mt-1 truncate text-xs text-faint">{hint}</p>}
    </div>
  )
}
