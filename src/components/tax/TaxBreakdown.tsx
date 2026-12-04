import { useState } from 'react'
import { ChevronDown, ExternalLink } from 'lucide-react'
import { Badge } from '../ui/Badge'
import { cn } from '../ui/cn'
import { formatCents } from '../../lib/format'
import { STATUS_LABEL, ruleByVersion } from '../../lib/tax/engine'
import type { BreakdownView } from '../../lib/tax/view'
import type { TaxStatus } from '../../types/db'

const TONE: Record<TaxStatus, 'success' | 'info' | 'danger' | 'neutral' | 'warning'> = {
  full: 'success',
  partial: 'info',
  unsupported: 'danger',
  manual: 'neutral',
  stale: 'warning',
}

export function TaxStatusBadge({ status }: { status: TaxStatus }) {
  return (
    <Badge tone={TONE[status]} dot>
      {status === 'stale' ? 'Перераховується' : STATUS_LABEL[status]}
    </Badge>
  )
}

const KIND_LABEL: Record<string, string> = {
  income_tax: 'Податок на доходи',
  social: 'Соціальні внески працівника',
  health: 'Медичне страхування працівника',
  other: 'Інші обов’язкові утримання',
}

/** Gross → deductions → net, with an expandable list of every deduction and employer costs shown apart. */
export function TaxBreakdown({ view, currency, defaultOpen = false, className }: { view: BreakdownView; currency: string; defaultOpen?: boolean; className?: string }) {
  const [open, setOpen] = useState(defaultOpen)
  const fmt = (c: number) => formatCents(c, currency)
  const employee = view.lines.filter((l) => l.kind !== 'employer')
  const employer = view.lines.filter((l) => l.kind === 'employer')
  const rule = view.ruleVersion ? ruleByVersion(view.ruleVersion) : undefined
  const groups = (['income_tax', 'social', 'health', 'other'] as const)
    .map((k) => ({ k, items: employee.filter((l) => l.kind === k) }))
    .filter((g) => g.items.length)

  return (
    <div className={cn('tabular text-sm', className)}>
      <dl className="grid gap-2">
        <Row label="Брутто" value={fmt(view.grossCents)} />
        <Row label={view.status === 'manual' || view.status === 'unsupported' ? 'Утримання (ручна оцінка)' : 'Податки і внески'} value={`− ${fmt(view.totalCents)}`} muted />
        <div className="my-1 border-t border-line" />
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-muted">Нетто</dt>
          <dd className="text-xl font-semibold tracking-tight text-success">{fmt(view.netCents)}</dd>
        </div>
      </dl>

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="mt-3 flex w-full items-center justify-between gap-2 rounded-md border border-line px-3 py-2 text-left text-[13px] text-muted hover:text-fg"
      >
        <span>Детальна розбивка</span>
        <ChevronDown className={cn('size-4 transition-transform', open && 'rotate-180')} />
      </button>

      {open && (
        <div className="mt-3 grid gap-4">
          {view.reason && <p className="rounded-md border border-line bg-surface-2 px-3 py-2 text-[13px] text-muted">{view.reason}</p>}
          {groups.map((g) => (
            <div key={g.k}>
              <p className="mb-1.5 text-[11px] font-medium tracking-[0.06em] text-faint uppercase">{KIND_LABEL[g.k]}</p>
              <dl className="grid gap-1.5">
                {g.items.map((l) => (
                  <Row key={l.key} label={l.label} value={fmt(l.amountCents)} />
                ))}
              </dl>
            </div>
          ))}
          <dl className="grid gap-1.5 border-t border-line pt-3">
            <Row label="Усього утримань з працівника" value={fmt(view.totalCents)} strong />
          </dl>
          {employer.length > 0 && (
            <div>
              <p className="mb-1.5 text-[11px] font-medium tracking-[0.06em] text-faint uppercase">Внески роботодавця (не зменшують нетто)</p>
              <dl className="grid gap-1.5">
                {employer.map((l) => (
                  <Row key={l.key} label={l.label} value={fmt(l.amountCents)} muted />
                ))}
                <Row label="Повна вартість для роботодавця" value={fmt(view.grossCents + view.employerCents)} muted />
              </dl>
            </div>
          )}
          {(rule || view.limitations.length > 0) && (
            <div className="rounded-md border border-line px-3 py-2.5 text-xs text-muted">
              {rule && (
                <p className="mb-1.5">
                  Правила <span className="text-fg">{rule.version}</span> · податковий рік {rule.taxYear} · перевірено {rule.lastVerified.split('-').reverse().join('.')}
                </p>
              )}
              {view.limitations.length > 0 && (
                <ul className="grid list-disc gap-1 pl-4">
                  {view.limitations.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              )}
              {rule && (
                <ul className="mt-2 grid gap-1">
                  {rule.sources.map((s) => (
                    <li key={s.url}>
                      <a href={s.url} target="_blank" rel="noreferrer noopener" className="inline-flex items-start gap-1 text-info hover:underline">
                        <ExternalLink className="mt-0.5 size-3 shrink-0" />
                        <span>{s.title}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function Row({ label, value, strong, muted }: { label: string; value: string; strong?: boolean; muted?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="min-w-0 text-muted">{label}</dt>
      <dd className={cn('shrink-0 text-right', strong && 'font-semibold', muted && 'text-muted')}>{value}</dd>
    </div>
  )
}

