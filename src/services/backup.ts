import { supabase } from '../lib/supabase'
import { toAppError } from './errors'

/**
 * Full backup of one user's data as JSON. The same file moves data between the
 * website and the Android app (both directions) and protects the data on the phone.
 */
export const BACKUP_APP = 'worktime-salary-tracker'
export const BACKUP_VERSION = 1

// order matters: parents before children on import, children before parents on delete
const TABLES = ['work_objects', 'pay_periods', 'work_entries', 'salary_payments', 'holiday_withdrawals', 'sick_days', 'tax_calculations'] as const
type Table = (typeof TABLES)[number]
type Row = Record<string, unknown>

export interface Backup {
  app: typeof BACKUP_APP
  version: number
  exported_at: string
  profile: Row | null
  settings: Row | null
  tables: Record<Table, Row[]>
}

const PAGE = 1000

async function all(table: string, userCol: string, userId: string): Promise<Row[]> {
  const out: Row[] = []
  for (let from = 0; ; from += PAGE) {
    const res = await supabase.from(table).select('*').eq(userCol, userId).order('id', { ascending: true }).range(from, from + PAGE - 1)
    if (res.error) {
      // a table this database does not have yet (e.g. an older website schema): nothing to export
      if (res.error.code === '42P01' || res.error.code === 'PGRST205') return out
      throw toAppError(res.error, 'Не вдалося прочитати дані для копії')
    }
    out.push(...((res.data ?? []) as Row[]))
    if (!res.data || res.data.length < PAGE) break
  }
  return out
}

export async function exportBackup(userId: string): Promise<Backup> {
  const [profile, settings] = await Promise.all([all('profiles', 'id', userId), all('user_settings', 'user_id', userId)])
  const tables = {} as Record<Table, Row[]>
  for (const t of TABLES) tables[t] = await all(t, 'user_id', userId)
  return { app: BACKUP_APP, version: BACKUP_VERSION, exported_at: new Date().toISOString(), profile: profile[0] ?? null, settings: settings[0] ?? null, tables }
}

export function parseBackup(text: string): Backup {
  let data: Backup
  try {
    data = JSON.parse(text) as Backup
  } catch {
    throw new Error('Це не файл резервної копії (не JSON)')
  }
  if (data?.app !== BACKUP_APP || typeof data.version !== 'number' || !data.tables) throw new Error('Це не резервна копія WorkTime')
  if (data.version > BACKUP_VERSION) throw new Error('Копія зроблена новішою версією застосунку. Оновіть застосунок.')
  return data
}

export function backupSummary(b: Backup) {
  return {
    objects: b.tables.work_objects?.length ?? 0,
    entries: b.tables.work_entries?.length ?? 0,
    periods: b.tables.pay_periods?.length ?? 0,
    payments: b.tables.salary_payments?.length ?? 0,
    withdrawals: b.tables.holiday_withdrawals?.length ?? 0,
    sickDays: b.tables.sick_days?.length ?? 0,
  }
}

const strip = (r: Row, drop: string[]) => Object.fromEntries(Object.entries(r).filter(([k]) => !drop.includes(k)))

/** Replace all of this user's data with the backup. */
export async function restoreBackup(userId: string, b: Backup): Promise<void> {
  const fail = (e: { message: string; code?: string } | null, msg: string) => {
    if (e) throw toAppError(e, msg)
  }
  // 1. delete current data, children first. Saved tax calculations are an append-only log
  // (the website does not allow deleting them): they stay, only missing ones are added
  for (const t of [...TABLES].reverse().filter((x) => x !== 'tax_calculations')) {
    const res = await supabase.from(t).delete().eq('user_id', userId)
    if (res.error && res.error.code !== '42P01' && res.error.code !== 'PGRST205') fail(res.error, 'Не вдалося очистити поточні дані')
  }
  // 2. settings and profile first, so new periods follow the restored rule
  if (b.settings) {
    const res = await supabase.from('user_settings').update(strip(b.settings, ['id', 'user_id', 'created_at', 'updated_at'])).eq('user_id', userId)
    fail(res.error, 'Не вдалося відновити налаштування')
  }
  if (b.profile) {
    const res = await supabase.from('profiles').update(strip(b.profile, ['id', 'created_at', 'updated_at'])).eq('id', userId)
    fail(res.error, 'Не вдалося відновити профіль')
  }
  // 3. rows, parents first; the database recalculates every period total itself
  // every row gets a new id (references follow), so a copy can be restored into any account,
  // even next to the data it was made from
  const keptCalcs = new Set((await all('tax_calculations', 'user_id', userId)).map((r) => r.id))
  const ids = new Map<unknown, string>()
  const idFor = (old: unknown) => {
    if (!ids.has(old)) ids.set(old, crypto.randomUUID())
    return ids.get(old)!
  }
  const remap: Partial<Record<Table, string[]>> = { work_entries: ['work_object_id'], salary_payments: ['pay_period_id'], tax_calculations: ['pay_period_id'] }
  for (const t of TABLES) {
    const rows = (b.tables[t] ?? [])
      .filter((r) => t !== 'tax_calculations' || !keptCalcs.has(r.id))
      .map((r) => {
        const out: Row = { ...r, id: idFor(r.id), user_id: userId }
        for (const col of remap[t] ?? []) out[col] = idFor(r[col])
        return out
      })
    for (let i = 0; i < rows.length; i += 200) {
      const res = await supabase.from(t).insert(rows.slice(i, i + 200))
      if (res.error && (res.error.code === '42P01' || res.error.code === 'PGRST205')) throw toAppError(null, `У цій базі ще немає таблиці ${t}: спершу оновіть базу даних`)
      fail(res.error, `Не вдалося відновити дані (${t})`)
    }
  }
  // 4. an entry takes its object's current rate on insert; put back the rate it was saved with
  const objectRate = new Map((b.tables.work_objects ?? []).map((o) => [o.id, o.hourly_rate]))
  for (const e of b.tables.work_entries ?? []) {
    if (e.hourly_rate !== undefined && Number(e.hourly_rate ?? NaN) !== Number(objectRate.get(e.work_object_id) ?? NaN)) {
      const res = await supabase.from('work_entries').update({ hourly_rate: e.hourly_rate }).eq('id', idFor(e.id))
      fail(res.error, 'Не вдалося відновити ставку запису')
    }
  }
}
