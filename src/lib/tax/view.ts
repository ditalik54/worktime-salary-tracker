import { toScaled } from '../money'
import type { TaxResult } from './engine'
import type { PayPeriod, StoredBreakdown, TaxStatus } from '../../types/db'

/** Display model shared by stored (period) and live (calculator) results; amounts in cents. */
export interface BreakdownView {
  status: TaxStatus
  grossCents: number
  incomeTaxCents: number
  socialCents: number
  healthCents: number
  otherCents: number
  totalCents: number
  netCents: number
  employerCents: number
  lines: Array<{ key: string; label: string; kind: string; amountCents: number }>
  ruleVersion: string | null
  taxYear: number | null
  limitations: string[]
  reason?: string
}

export function viewFromStored(b: StoredBreakdown): BreakdownView {
  return {
    status: b.status,
    grossCents: toScaled(b.gross),
    incomeTaxCents: toScaled(b.incomeTax),
    socialCents: toScaled(b.social),
    healthCents: toScaled(b.health),
    otherCents: toScaled(b.other),
    totalCents: toScaled(b.total),
    netCents: toScaled(b.net),
    employerCents: toScaled(b.employer),
    lines: b.lines.map((l) => ({ key: l.key, label: l.label, kind: l.kind, amountCents: toScaled(l.amount) })),
    ruleVersion: b.ruleVersion,
    taxYear: b.taxYear,
    limitations: b.limitations ?? [],
  }
}

export function viewFromResult(r: TaxResult): BreakdownView {
  return {
    status: r.status,
    grossCents: r.grossCents,
    incomeTaxCents: r.incomeTaxCents,
    socialCents: r.socialCents,
    healthCents: r.healthCents,
    otherCents: r.otherCents,
    totalCents: r.totalDeductionsCents,
    netCents: r.netCents,
    employerCents: r.employerCents,
    lines: r.lines,
    ruleVersion: r.ruleVersion,
    taxYear: r.taxYear,
    limitations: r.limitations,
    reason: r.reason,
  }
}

/** Manual estimate (one percentage) shown in the same shape, clearly labelled. */
export function viewManual(grossCents: number, taxCents: number, status: TaxStatus, reason?: string): BreakdownView {
  return {
    status,
    grossCents,
    incomeTaxCents: 0,
    socialCents: 0,
    healthCents: 0,
    otherCents: taxCents,
    totalCents: taxCents,
    netCents: grossCents - taxCents,
    employerCents: 0,
    lines: [{ key: 'manual', label: 'Ручна оцінка утримань', kind: 'other', amountCents: taxCents }],
    ruleVersion: null,
    taxYear: null,
    limitations: [],
    reason,
  }
}


/** Display model for a stored pay period (engine breakdown or manual estimate). */
export function periodView(p: PayPeriod): BreakdownView {
  if (p.tax_breakdown && (p.tax_status === 'full' || p.tax_status === 'partial')) return viewFromStored(p.tax_breakdown)
  const reason =
    p.tax_status === 'unsupported'
      ? 'Для цієї країни, договору або року перевірених правил немає. Показано вашу ручну оцінку.'
      : p.tax_status === 'stale'
        ? 'Розрахунок оновлюється після зміни годин.'
        : 'Ручна оцінка: один відсоток від брутто. Це не офіційний податковий розрахунок.'
  return viewManual(toScaled(p.gross_salary), toScaled(p.tax_amount), p.tax_status, reason)
}
