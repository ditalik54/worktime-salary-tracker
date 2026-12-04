import type { ReactNode } from 'react'
import { Logo } from '../../components/layout/Logo'

export function AuthLayout({ title, subtitle, children, footer }: { title: string; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-5 pt-8 pb-10 sm:px-6">
      <div className="animate-pop-in w-full max-w-[380px]">
        <div className="mb-6 flex flex-col items-center gap-1">
          <Logo className="text-[40px]" />
          <p className="text-[12px] tracking-[0.08em] text-faint uppercase">Облік часу і зарплати</p>
        </div>
        <div className="rounded-lg border border-line bg-surface px-5 py-6 shadow-card sm:px-7 sm:py-7">
          <h1 className="text-[19px] font-semibold tracking-[-0.01em]">{title}</h1>
          {subtitle && <p className="mt-1.5 text-sm text-muted">{subtitle}</p>}
          <div className="mt-5">{children}</div>
        </div>
        {footer && <div className="mt-5 text-center text-sm text-muted">{footer}</div>}
      </div>
    </div>
  )
}
