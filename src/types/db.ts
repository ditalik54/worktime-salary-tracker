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
}

export interface WorkObject {
  id: string
  user_id: string
  name: string
  address: string | null
  description: string | null
  status: ObjectStatus
  created_at: string
}

export interface WorkEntry {
  id: string
  user_id: string
  work_object_id: string
  work_date: string
  hours: Numeric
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
export type WorkObjectInput = Pick<WorkObject, 'name' | 'address' | 'description'>
export type PaymentInput = Pick<SalaryPayment, 'pay_period_id' | 'payment_date' | 'payment_type' | 'comment'> & { amount: number }
export type SettingsInput = {
  hourly_rate: number
  tax_percentage: number
  currency: string
  payment_day: number
  period_start_day: number
}
