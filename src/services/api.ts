import { supabase } from '../lib/supabase'
import type { RealignPeriod, SyncPlan } from '../lib/payPeriodSync'
import type { HistoryInsert, TaxPatch } from '../lib/taxSync'
import type {
  HolidayWithdrawal,
  HolidayWithdrawalInput,
  SickDay,
  SickDayInput,
  PayPeriod,
  PaymentInput,
  Profile,
  SalaryPayment,
  SettingsInput,
  TaxCalculationRow,
  UserSettings,
  WorkEntry,
  WorkEntryInput,
  WorkObject,
  WorkObjectInput,
} from '../types/db'
import { toAppError } from './errors'

/**
 * All database access goes through this module. Row Level Security on the
 * server guarantees each query only ever sees the signed-in user's rows;
 * user_id defaults to auth.uid() in the database.
 */

const PAGE = 1000

async function fetchAllRows<T>(table: string, order: { column: string; ascending: boolean }): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from(table)
      .select('*')
      .order(order.column, { ascending: order.ascending })
      .order('id', { ascending: true })
      .range(from, from + PAGE - 1)
    if (error) throw toAppError(error, 'Не вдалося завантажити дані')
    out.push(...((data ?? []) as T[]))
    if (!data || data.length < PAGE) break
  }
  return out
}

function check<T>(res: { data: T | null; error: unknown }, msg: string): T {
  if (res.error) throw toAppError(res.error, msg)
  if (res.data === null) throw toAppError(null, msg)
  return res.data
}

// ---------- profile & settings ----------
export async function getProfile(userId: string): Promise<Profile | null> {
  const res = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
  if (res.error) throw toAppError(res.error, 'Не вдалося завантажити профіль')
  return res.data as Profile | null
}

export async function upsertProfile(userId: string, fullName: string): Promise<Profile> {
  const res = await supabase.from('profiles').upsert({ id: userId, full_name: fullName.trim() || null }).select().single()
  return check(res, 'Не вдалося зберегти профіль') as Profile
}

export async function getSettings(userId: string): Promise<UserSettings> {
  const res = await supabase.from('user_settings').select('*').eq('user_id', userId).maybeSingle()
  if (res.error) throw toAppError(res.error, 'Не вдалося завантажити налаштування')
  if (res.data) return res.data as UserSettings
  // Fallback if the signup trigger was not installed yet
  const created = await supabase.from('user_settings').insert({ user_id: userId }).select().single()
  return check(created, 'Не вдалося створити налаштування') as UserSettings
}

export async function updateSettings(userId: string, input: SettingsInput): Promise<UserSettings> {
  const res = await supabase.from('user_settings').update(input).eq('user_id', userId).select().single()
  return check(res, 'Не вдалося зберегти налаштування') as UserSettings
}

// ---------- work objects ----------
export const listObjects = () => fetchAllRows<WorkObject>('work_objects', { column: 'created_at', ascending: true })

export async function createObject(input: WorkObjectInput): Promise<WorkObject> {
  const res = await supabase.from('work_objects').insert(input).select().single()
  return check(res, "Не вдалося створити об'єкт") as WorkObject
}

export async function updateObject(id: string, input: Partial<WorkObjectInput> & { status?: WorkObject['status'] }): Promise<WorkObject> {
  const res = await supabase.from('work_objects').update(input).eq('id', id).select().single()
  return check(res, "Не вдалося оновити об'єкт") as WorkObject
}

/**
 * Delete an object. Its hours are first moved to another object (moveTo) or deleted
 * together with it; only then the object itself is removed.
 */
export async function deleteObject(id: string, moveTo: string | null): Promise<void> {
  if (moveTo) {
    const mv = await supabase.from('work_entries').update({ work_object_id: moveTo }).eq('work_object_id', id)
    if (mv.error) throw toAppError(mv.error, 'Не вдалося перенести години')
  } else {
    const del = await supabase.from('work_entries').delete().eq('work_object_id', id)
    if (del.error) throw toAppError(del.error, "Не вдалося видалити години об'єкта")
  }
  const res = await supabase.from('work_objects').delete().eq('id', id).select('id')
  if (res.error) throw toAppError(res.error, "Не вдалося видалити об'єкт")
  if (!res.data?.length) throw toAppError(null, "Об'єкт не знайдено або вже видалено")
}

// ---------- work entries ----------
export const listEntries = () => fetchAllRows<WorkEntry>('work_entries', { column: 'work_date', ascending: false })

export async function createEntry(input: WorkEntryInput): Promise<WorkEntry> {
  const res = await supabase.from('work_entries').insert(input).select().single()
  return check(res, 'Не вдалося зберегти запис') as WorkEntry
}

/** Insert several entries in one request (all or nothing). */
export async function createEntries(input: WorkEntryInput[]): Promise<void> {
  if (!input.length) return
  const res = await supabase.from('work_entries').insert(input).select('id')
  if (res.error) throw toAppError(res.error, 'Не вдалося зберегти записи')
}

export async function updateEntry(id: string, input: WorkEntryInput): Promise<WorkEntry> {
  const res = await supabase.from('work_entries').update(input).eq('id', id).select().single()
  return check(res, 'Не вдалося оновити запис') as WorkEntry
}

export async function deleteEntry(id: string): Promise<void> {
  const res = await supabase.from('work_entries').delete().eq('id', id).select('id')
  if (res.error) throw toAppError(res.error, 'Не вдалося видалити запис')
  if (!res.data?.length) throw toAppError(null, 'Запис не знайдено або вже видалено')
}

// ---------- pay periods ----------
export const listPeriods = () => fetchAllRows<PayPeriod>('pay_periods', { column: 'period_start', ascending: false })

export async function applySyncPlan(plan: SyncPlan): Promise<void> {
  // country or currency changed: closed periods are re-opened for a moment, moved to the new
  // country and currency, and closed again; the tax rule is picked again for the new country
  for (const r of plan.relocate) {
    const { id, was_finalized, ...fields } = r
    if (was_finalized) {
      const open = await supabase.from('pay_periods').update({ is_finalized: false }).eq('id', id)
      if (open.error) throw toAppError(open.error, 'Не вдалося відкрити період')
    }
    const res = await supabase
      .from('pay_periods')
      .update({ ...fields, tax_rule_version: null, tax_breakdown: null, tax_status: 'stale', is_finalized: was_finalized })
      .eq('id', id)
    if (res.error) throw toAppError(res.error, 'Не вдалося перенести період на нову країну')
  }
  if (plan.finalize.length) {
    const res = await supabase.from('pay_periods').update({ is_finalized: true }).in('id', plan.finalize)
    if (res.error) throw toAppError(res.error, 'Не вдалося закрити період')
  }
  for (const u of plan.updateSnapshot) {
    const { id, ...rest } = u
    const res = await supabase.from('pay_periods').update(rest).eq('id', id).eq('is_finalized', false)
    if (res.error) throw toAppError(res.error, 'Не вдалося оновити період')
  }
  if (plan.inserts.length) {
    const res = await supabase.from('pay_periods').insert(plan.inserts)
    if (res.error) throw toAppError(res.error, 'Не вдалося створити період')
  }
}

export async function setPeriodFinalized(id: string, finalized: boolean): Promise<void> {
  const res = await supabase.from('pay_periods').update({ is_finalized: finalized }).eq('id', id)
  if (res.error) throw toAppError(res.error, 'Не вдалося змінити статус періоду')
}

/** Correct the rate/tax snapshot of a period (re-opens, updates, finalizes again if it was closed). */
export async function updatePeriodSnapshot(p: PayPeriod, rate: number, tax: number): Promise<void> {
  if (p.is_finalized) await setPeriodFinalized(p.id, false)
  const res = await supabase
    .from('pay_periods')
    .update({ hourly_rate_snapshot: rate, tax_percentage_snapshot: tax, is_finalized: p.is_finalized })
    .eq('id', p.id)
  if (res.error) throw toAppError(res.error, 'Не вдалося оновити ставку періоду')
}

/** Black hours for a whole period; the database recalculates pay, holiday pay and payout. */
export async function updatePeriodBlackHours(id: string, hours: number): Promise<void> {
  const res = await supabase.from('pay_periods').update({ black_hours: hours }).eq('id', id)
  if (res.error) throw toAppError(res.error, 'Не вдалося зберегти додаткові години')
}

/** Save an edited period report, or null to go back to the generated one. */
export async function updatePeriodReport(id: string, text: string | null): Promise<void> {
  const res = await supabase.from('pay_periods').update({ report_text: text }).eq('id', id)
  if (res.error) throw toAppError(res.error, 'Не вдалося зберегти звіт')
}

/**
 * Delete one pay period with no payments (its saved calculations go with it, entries stay).
 * The paid_amount = 0 filter makes the database skip a period that has payments.
 */
export async function deletePeriod(id: string): Promise<void> {
  const res = await supabase.from('pay_periods').delete().eq('id', id).eq('paid_amount', 0).select('id')
  if (res.error) throw toAppError(res.error, 'Не вдалося видалити період')
  if (!res.data?.length) throw new Error('Період має виплати. Спочатку видаліть їх в «Історії виплат».')
}

/**
 * Remove periods that are empty, so they are rebuilt only when needed.
 * The filters repeat the safety checks in the query: never a period with payments,
 * black hours or an edited report.
 */
export async function deleteRebuildablePeriods(ids: string[]): Promise<void> {
  const res = await supabase.from('pay_periods').delete().in('id', ids).eq('paid_amount', 0).eq('black_hours', 0).is('report_text', null)
  if (res.error) throw toAppError(res.error, 'Не вдалося прибрати порожні періоди')
}

/** Rebuild all periods to a new layout in one transaction; payments move with them. */
export async function realignPeriods(expectedIds: string[], layout: RealignPeriod[]): Promise<void> {
  const res = await supabase.rpc('realign_pay_periods', { p_expected: expectedIds, p_periods: layout })
  if (res.error) throw toAppError(res.error, 'Не вдалося перебудувати періоди')
}

// ---------- payments ----------
export const listPayments = () => fetchAllRows<SalaryPayment>('salary_payments', { column: 'payment_date', ascending: false })

export async function createPayment(input: PaymentInput): Promise<SalaryPayment> {
  const res = await supabase.from('salary_payments').insert(input).select().single()
  return check(res, 'Не вдалося зберегти виплату') as SalaryPayment
}

export async function updatePayment(id: string, input: Omit<PaymentInput, 'pay_period_id'>): Promise<SalaryPayment> {
  const res = await supabase.from('salary_payments').update(input).eq('id', id).select().single()
  return check(res, 'Не вдалося оновити виплату') as SalaryPayment
}

export async function deletePayment(id: string): Promise<void> {
  const res = await supabase.from('salary_payments').delete().eq('id', id).select('id')
  if (res.error) throw toAppError(res.error, 'Не вдалося видалити виплату')
  if (!res.data?.length) throw toAppError(null, 'Виплату не знайдено')
}

// ---------- tax calculations ----------
/** Write recomputed breakdowns (never touches the rate/tax snapshot of a finalized period). */
export async function applyTaxPatches(patches: TaxPatch[]): Promise<void> {
  for (const t of patches) {
    const res = await supabase.from('pay_periods').update(t.patch).eq('id', t.id)
    if (res.error) throw toAppError(res.error, 'Не вдалося зберегти податковий розрахунок')
  }
  await insertTaxHistory(patches.flatMap((t) => (t.history ? [t.history] : [])))
}

/** Append rows to the calculation history (insert-only table). */
export async function insertTaxHistory(rows: HistoryInsert[]): Promise<void> {
  if (!rows.length) return
  const res = await supabase.from('tax_calculations').insert(rows)
  if (res.error) throw toAppError(res.error, 'Не вдалося зберегти історію розрахунку')
}

export const listTaxCalculations = () => fetchAllRows<TaxCalculationRow>('tax_calculations', { column: 'calculated_at', ascending: false })

// ---------- holiday pay fund withdrawals ----------
/** Empty list when the table is not installed yet, so the rest of the app keeps working. */
export async function listHolidayWithdrawals(): Promise<HolidayWithdrawal[]> {
  const res = await supabase.from('holiday_withdrawals').select('*').order('taken_on', { ascending: false })
  if (res.error) {
    if (res.error.code === '42P01' || res.error.code === 'PGRST205') return []
    throw toAppError(res.error, 'Не вдалося завантажити фонд відпускних')
  }
  return (res.data ?? []) as HolidayWithdrawal[]
}

export async function createHolidayWithdrawal(input: HolidayWithdrawalInput): Promise<void> {
  const res = await supabase.from('holiday_withdrawals').insert(input).select('id')
  if (res.error) throw toAppError(res.error, 'Не вдалося зберегти зняття з фонду')
}

export async function deleteHolidayWithdrawal(id: string): Promise<void> {
  const res = await supabase.from('holiday_withdrawals').delete().eq('id', id).select('id')
  if (res.error) throw toAppError(res.error, 'Не вдалося видалити запис')
  if (!res.data?.length) throw toAppError(null, 'Запис не знайдено')
}

// ---------- sick leave (Poland) ----------
/** Empty list when the table is not installed yet, so the rest of the app keeps working. */
export async function listSickDays(): Promise<SickDay[]> {
  const res = await supabase.from('sick_days').select('*').order('sick_date', { ascending: false })
  if (res.error) {
    if (res.error.code === '42P01' || res.error.code === 'PGRST205') return []
    throw toAppError(res.error, 'Не вдалося завантажити лікарняні')
  }
  return (res.data ?? []) as SickDay[]
}

/** One row per day; a day that already has sick leave gets the new amount. */
export async function saveSickDays(rows: SickDayInput[]): Promise<void> {
  if (!rows.length) return
  const res = await supabase.from('sick_days').upsert(rows, { onConflict: 'user_id,sick_date' }).select('id')
  if (res.error) {
    if (res.error.code === '42P01' || res.error.code === 'PGRST205') throw toAppError(null, 'Лікарняні ще не увімкнені в базі даних (потрібно виконати SQL-оновлення)')
    throw toAppError(res.error, 'Не вдалося зберегти лікарняний')
  }
}

export async function deleteSickDays(ids: string[]): Promise<void> {
  if (!ids.length) return
  const res = await supabase.from('sick_days').delete().in('id', ids).select('id')
  if (res.error) throw toAppError(res.error, 'Не вдалося видалити лікарняний')
}

// ---------- change detection ----------
/** Short text that changes when any of the user's data changes; null when the database has no such function yet. */
export async function getDataFingerprint(): Promise<string | null> {
  const res = await supabase.rpc('data_fingerprint')
  if (res.error) {
    if (res.error.code === 'PGRST202' || res.error.code === '42883') return null
    throw toAppError(res.error, 'Не вдалося перевірити зміни')
  }
  return typeof res.data === 'string' ? res.data : null
}
