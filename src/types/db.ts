/** Row types mirroring supabase/migrations. NUMERIC columns arrive as numbers or strings. */
export type Numeric = number | string

export type ObjectStatus = 'active' | 'archived'
export type PaymentStatus = 'pending' | 'partially_paid' | 'paid'
export type PaymentType = 'advance' | 'partial' | 'salary'

export interface Profile {
  id: string
  full_name: string | null
  created_at: string
}

export interface UserSettings {
  id: string
  user_id: string
  hourly_rate: Numeric
  tax_percentage: Numeric
  currency: string
  payment_day: number
  period_start_day: number
  work_country: string
  tax_residence: string
  contract_type: string
  tax_year: number | null
  tax_params: TaxParamsJson
  currency_manual: boolean
  pay_basis: PayBasis
  monthly_salary: Numeric
  calc_mode: 'gross' | 'net'
}

export type PayBasis = 'hourly' | 'monthly'
export type TaxStatus = 'manual' | 'full' | 'partial' | 'unsupported' | 'stale'
export type TaxParamsJson = Record<string, boolean | number | undefined>

/** Stored on pay_periods.tax_breakdown and tax_calculations.breakdown (amounts in currency units). */
export interface StoredBreakdown {
  gross: number
  status: 'full' | 'partial'
  ruleVersion: string
  taxYear: number
  lines: Array<{ key: string; label: string; kind: string; amount: number }>
  incomeTax: number
  social: number
  health: number
  other: number
  total: number
  net: number
  employer: number
  limitations: string[]
  /** year-to-date contribution of this period, minor units */
  ytd: { grossCents: number; pensionBaseCents: number; taxBaseCents: number; exemptCents: number }
}

export interface WorkObject {
  id: string
  user_id: string
  name: string
  address: string | null
  description: string | null
  status: ObjectStatus
  hourly_rate?: Numeric | null
  created_at: string
}

export interface WorkEntry {
  id: string
  user_id: string
  work_object_id: string
  work_date: string
  hours: Numeric
  hourly_rate?: Numeric | null
  comment: string | null
  created_at: string
  updated_at: string
}

export interface PayPeriod {
  id: string
  user_id: string
  period_start: string
  period_end: string
  payment_date: string | null
  hourly_rate_snapshot: Numeric
  tax_percentage_snapshot: Numeric
  currency: string
  total_hours: Numeric
  gross_salary: Numeric
  tax_amount: Numeric
  net_salary: Numeric
  paid_amount: Numeric
  status: PaymentStatus
  is_finalized: boolean
  finalized_at: string | null
  created_at: string
  work_country: string | null
  tax_residence: string | null
  contract_type: string
  tax_year: number | null
  tax_params: TaxParamsJson
  tax_rule_version: string | null
  tax_status: TaxStatus
  deductions_total: Numeric | null
  tax_breakdown: StoredBreakdown | null
  tax_calculated_at: string | null
  pay_basis: PayBasis
  monthly_salary_snapshot: Numeric
  /** black hours for the whole period (entered once, untaxed, not in the official report) */
  black_hours?: Numeric
  /** Sweden: 30, otherwise 0 */
  black_tax_rate?: Numeric
  black_tax?: Numeric
  black_net?: Numeric
  /** worked hours minus black hours (hourly pay) */
  official_hours?: Numeric
  /** value of all worked hours before black hours are taken out */
  worked_gross?: Numeric
  black_pay?: Numeric
  /** holiday pay rate in % (13 in Sweden, 0 elsewhere), set by the database from work_country */
  holiday_rate?: Numeric
  /** holiday pay on the official gross: accumulated separately, not paid out with the period */
  holiday_pay?: Numeric
  black_holiday_pay?: Numeric
  black_total?: Numeric
  /** net salary + black total: what is actually paid for the period */
  actual_total?: Numeric
  /** sick days in the period and their sum (added to actual_total as entered) */
  sick_days?: Numeric
  sick_pay?: Numeric
  /** edited period report (null = generated from the entries) */
  report_text?: string | null
}

export interface TaxCalculationRow {
  id: string
  user_id: string
  pay_period_id: string
  calculated_at: string
  reason: 'period' | 'finalized' | 'payment'
  work_country: string
  tax_residence: string
  contract_type: string
  currency: string
  tax_year: number | null
  rule_version: string | null
  status: 'manual' | 'full' | 'partial' | 'unsupported'
  params: TaxParamsJson
  gross: Numeric
  income_tax: Numeric
  employee_social: Numeric
  employee_health: Numeric
  other_deductions: Numeric
  total_deductions: Numeric
  net: Numeric
  employer_total: Numeric
  breakdown: StoredBreakdown | Record<string, never>
}

export interface SalaryPayment {
  id: string
  user_id: string
  pay_period_id: string
  amount: Numeric
  payment_date: string
  payment_type: PaymentType
  comment: string | null
  created_at: string
}

export type WorkEntryInput = Pick<WorkEntry, 'work_object_id' | 'work_date' | 'comment'> & { hours: number }
export type WorkObjectInput = Pick<WorkObject, 'name' | 'address' | 'description'> & { hourly_rate?: number | null }
export type PaymentInput = Pick<SalaryPayment, 'pay_period_id' | 'payment_date' | 'payment_type' | 'comment'> & { amount: number }
export type SettingsInput = Partial<{
  hourly_rate: number
  tax_percentage: number
  currency: string
  payment_day: number
  period_start_day: number
  work_country: string
  tax_residence: string
  contract_type: string
  tax_year: number | null
  tax_params: TaxParamsJson
  currency_manual: boolean
  pay_basis: PayBasis
  monthly_salary: number
  calc_mode: 'gross' | 'net'
}>

/** Money taken out of the Swedish holiday pay fund. */
export interface HolidayWithdrawal {
  id: string
  user_id: string
  country: string
  currency: string
  amount: Numeric
  taken_on: string
  comment: string | null
  created_at: string
}
export interface SickDay {
  id: string
  user_id: string
  sick_date: string
  /** money for that day, as the user entered it */
  amount: Numeric
  comment: string | null
  created_at: string
  updated_at: string
}
export type SickDayInput = Pick<SickDay, 'sick_date' | 'comment'> & { amount: number }

export type HolidayWithdrawalInput = Pick<HolidayWithdrawal, 'country' | 'currency' | 'taken_on' | 'comment'> & { amount: number }
