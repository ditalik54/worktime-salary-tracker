import type { ReactNode } from 'react'
import { cn } from './cn'

interface StatCardProps {
  label: string
  value: ReactNode
  hint?: ReactNode
  icon?: ReactNode
  tone?: 'accent' | 'success' | 'warning' | 'neutral' | 'danger' | 'info'
  className?: string
}

const tones = {
  accent: 'text-accent',
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-danger',
  info: 'text-info',
  neutral: 'text-faint',
}

export function StatCard({ label, value, hint, icon, tone = 'neutral', className }: StatCardProps) {
  return (
    <div className={cn('rounded-lg border border-line bg-surface px-4 py-3.5 shadow-card sm:px-5 sm:py-4', className)}>
      <div className="flex items-center gap-1.5">
        {icon && <span className={cn('shrink-0 [&>svg]:size-[14px]', tones[tone])}>{icon}</span>}
        <p className="truncate text-[12px] font-medium tracking-[0.01em] text-muted uppercase">{label}</p>
      </div>
      <p className="tabular mt-2 truncate text-[19px] font-semibold tracking-[-0.01em] sm:text-[22px]">{value}</p>
      {hint && <p className="mt-0.5 truncate text-xs text-faint">{hint}</p>}
    </div>
  )
}
