import { toScaled } from './money'
import { EMPTY_YTD, addYtd, calculateWithRule, ruleByVersion, supportFor, type TaxParams, type TaxResult, type YearToDate } from './tax/engine'
import type { TaxRuleDef } from './tax/rules'
import type { PayPeriod, StoredBreakdown, TaxCalculationRow } from '../types/db'

export type HistoryInsert = Omit<TaxCalculationRow, 'id' | 'user_id' | 'calculated_at'>

export interface TaxPatch {
  id: string
  patch: Pick<PayPeriod, 'tax_breakdown' | 'deductions_total' | 'tax_status' | 'tax_calculated_at'> & { tax_rule_version?: string }
  history: HistoryInsert | null
}

const toUnits = (cents: number) => cents / 100

function paramsKey(p: Record<string, unknown> | undefined): string {
  const x = p ?? {}
  return Object.keys(x)
    .filter((k) => x[k])
    .sort()
    .map((k) => (x[k] === true ? k : `${k}=${String(x[k])}`))
    .join(',')
}

export function toStored(r: TaxResult, rule: TaxRuleDef, params: TaxParams): StoredBreakdown & { params: string } {
  return {
    gross: toUnits(r.grossCents),
    status: rule.status === 'partial' ? 'partial' : 'full',
    ruleVersion: rule.version,
    taxYear: rule.taxYear,
    lines: r.lines.map((l) => ({ key: l.key, label: l.label, kind: l.kind, amount: toUnits(l.amountCents) })),
    incomeTax: toUnits(r.incomeTaxCents),
    social: toUnits(r.socialCents),
    health: toUnits(r.healthCents),
    other: toUnits(r.otherCents),
    total: toUnits(r.totalDeductionsCents),
    net: toUnits(r.netCents),
    employer: toUnits(r.employerCents),
    limitations: r.limitations,
    ytd: r.ytdDelta,
    params: paramsKey(params as Record<string, unknown>),
  }
}

export function historyRow(p: PayPeriod, b: StoredBreakdown, reason: HistoryInsert['reason']): HistoryInsert {
  return {
    pay_period_id: p.id,
    reason,
    work_country: p.work_country ?? 'PL',
    tax_residence: p.tax_residence ?? p.work_country ?? 'PL',
    contract_type: p.contract_type,
    currency: p.currency,
    tax_year: b.taxYear,
    rule_version: b.ruleVersion,
    status: b.status,
    params: p.tax_params ?? {},
    gross: b.gross,
    income_tax: b.incomeTax,
    employee_social: b.social,
    employee_health: b.health,
    other_deductions: b.other,
    total_deductions: b.total,
    net: b.net,
    employer_total: b.employer,
    breakdown: b,
  }
}

/** History row for a manual / unsupported period (one percentage, labelled as an estimate). */
export function manualHistoryRow(p: PayPeriod, reason: HistoryInsert['reason']): HistoryInsert {
  const gross = toUnits(toScaled(p.gross_salary))
  const tax = toUnits(toScaled(p.tax_amount))
  return {
    pay_period_id: p.id,
    reason,
    work_country: p.work_country ?? 'PL',
    tax_residence: p.tax_residence ?? p.work_country ?? 'PL',
    contract_type: p.contract_type,
    currency: p.currency,
    tax_year: null,
    rule_version: null,
    status: p.tax_status === 'unsupported' ? 'unsupported' : 'manual',
    params: p.tax_params ?? {},
    gross,
    income_tax: 0,
    employee_social: 0,
    employee_health: 0,
    other_deductions: tax,
    total_deductions: tax,
    net: toUnits(toScaled(p.gross_salary) - toScaled(p.tax_amount)),
    employer_total: 0,
    breakdown: {},
  }
}

/**
 * Work out which pay periods need their tax breakdown (re)computed.
 *
 * - Periods are processed oldest first so year-to-date thresholds and caps carry over.
 * - Open periods use the rule that applies to their pay date (or the chosen tax year).
 * - Finalized periods keep the rule version they were first calculated with; if their
 *   gross changes (a late entry), they are recomputed with that same version, never a newer one.
 * - Combinations without a verified rule are marked unsupported and use the manual percentage.
 */
export function planTaxUpdates(periods: PayPeriod[], nowIso: string): TaxPatch[] {
  const out: TaxPatch[] = []
  const ytd = new Map<string, YearToDate>()
  const sorted = [...periods].sort((a, b) => (a.period_start < b.period_start ? -1 : 1))

  for (const p of sorted) {
    if (p.contract_type === 'manual') continue
    const country = p.work_country ?? 'PL'
    const params = (p.tax_params ?? {}) as TaxParams
    let rule: TaxRuleDef | undefined
    if (p.is_finalized && p.tax_rule_version) {
      rule = ruleByVersion(p.tax_rule_version)
    } else {
      const s = supportFor({
        workCountry: country,
        taxResidence: p.tax_residence ?? country,
        contract: p.contract_type,
        payDate: p.payment_date ?? p.period_end,
        taxYear: p.tax_year,
      })
      rule = s.status === 'full' || s.status === 'partial' ? s.rule : undefined
    }

    if (!rule) {
      if (p.tax_status !== 'unsupported' || p.tax_breakdown !== null || p.deductions_total !== null) {
        out.push({ id: p.id, patch: { tax_breakdown: null, deductions_total: null, tax_status: 'unsupported', tax_calculated_at: null }, history: null })
      }
      continue
    }

    const key = `${country}|${p.contract_type}|${rule.taxYear}`
    const before = ytd.get(key) ?? EMPTY_YTD
    const result = calculateWithRule(rule, toScaled(p.gross_salary), params, before)
    const stored = toStored(result, rule, params)
    ytd.set(key, addYtd(before, result.ytdDelta))

    const prev = p.tax_breakdown as (StoredBreakdown & { params?: string }) | null
    const same =
      prev &&
      p.tax_status !== 'stale' &&
      prev.ruleVersion === stored.ruleVersion &&
      toScaled(prev.gross) === toScaled(stored.gross) &&
      toScaled(prev.total) === toScaled(stored.total) &&
      toScaled(prev.employer) === toScaled(stored.employer) &&
      prev.params === stored.params
    if (same) continue

    const patch: TaxPatch['patch'] = {
      tax_breakdown: stored,
      deductions_total: stored.total,
      tax_status: stored.status,
      tax_calculated_at: nowIso,
    }
    if (!p.tax_rule_version || !p.is_finalized) patch.tax_rule_version = rule.version
    out.push({ id: p.id, patch, history: historyRow({ ...p, tax_status: stored.status }, stored, 'period') })
  }
  return out
}
