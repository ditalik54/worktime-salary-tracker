// @vitest-environment node
/**
 * End-to-end checks against a REAL Supabase stack (local `supabase start` or a test project).
 * Uses only the public key, exactly like the browser app does.
 *
 *   SUPABASE_TEST_URL=http://127.0.0.1:54321 SUPABASE_TEST_KEY=<publishable key> npm run test:integration
 *
 * Skipped when the variables are not set.
 */
import { describe, expect, it, beforeAll } from 'vitest'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { planPayPeriodSync } from '../../src/lib/payPeriodSync'
import { periodForDate } from '../../src/lib/periods'

const url = process.env.SUPABASE_TEST_URL
const key = process.env.SUPABASE_TEST_KEY
const run = url && key ? describe : describe.skip

function client() {
  return createClient(url!, key!, { auth: { persistSession: false, autoRefreshToken: false } })
}

async function newUser(name: string): Promise<{ sb: SupabaseClient; id: string; email: string; password: string }> {
  const sb = client()
  const email = `${name}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`
  const password = 'correct-horse-battery-1'
  const { data, error } = await sb.auth.signUp({ email, password, options: { data: { full_name: name } } })
  if (error) throw error
  if (!data.session) throw new Error('Email confirmations are enabled on this test stack; disable them for integration tests')
  return { sb, id: data.user!.id, email, password }
}

run('Supabase integration (real database, RLS on)', () => {
  let A: Awaited<ReturnType<typeof newUser>>
  let B: Awaited<ReturnType<typeof newUser>>
  let objA = ''
  let periodId = ''

  beforeAll(async () => {
    A = await newUser('alice')
    B = await newUser('bob')
  })

  it('signup creates profile and default settings', async () => {
    const { data: p } = await A.sb.from('profiles').select('*').single()
    expect(p.full_name).toBe('alice')
    const { data: s } = await A.sb.from('user_settings').select('*').single()
    expect(s).toMatchObject({ currency: 'PLN', payment_day: 25, period_start_day: 10 })
    await A.sb.from('user_settings').update({ hourly_rate: 30, tax_percentage: 12 }).eq('user_id', A.id)
  })

  it('creates objects and entries (multiple objects per day, decimal hours)', async () => {
    const { data: o1, error } = await A.sb.from('work_objects').insert({ name: 'Object A' }).select().single()
    expect(error).toBeNull()
    objA = o1.id
    const { data: o2 } = await A.sb.from('work_objects').insert({ name: 'Object B' }).select().single()
    const { error: e2 } = await A.sb.from('work_entries').insert([
      { work_object_id: objA, work_date: '2027-01-12', hours: 8 },
      { work_object_id: o2.id, work_date: '2027-01-12', hours: 4 },
      { work_object_id: objA, work_date: '2027-01-13', hours: 7.5 },
      { work_object_id: o2.id, work_date: '2027-01-14', hours: 8.25 },
    ])
    expect(e2).toBeNull()
    const { data } = await A.sb.from('work_entries').select('hours').eq('work_date', '2027-01-12')
    expect(data!.reduce((a, r) => a + Number(r.hours), 0)).toBe(12)
  })

  it('rejects invalid hours at the database level', async () => {
    const { error } = await A.sb.from('work_entries').insert({ work_object_id: objA, work_date: '2027-01-15', hours: 0 })
    expect(error?.code).toBe('23514')
  })

  it('app sync creates the pay period and the database computes the salary', async () => {
    const { data: entries } = await A.sb.from('work_entries').select('work_date')
    const plan = planPayPeriodSync(entries!.map((e) => e.work_date), '2027-01-20', { hourlyRate: 30, taxPercentage: 12, currency: 'PLN', rule: { startDay: 10, paymentDay: 25 } }, [])
    expect(plan.inserts).toHaveLength(1)
    const { error } = await A.sb.from('pay_periods').insert(plan.inserts)
    expect(error).toBeNull()
    const { data: p } = await A.sb.from('pay_periods').select('*').single()
    periodId = p.id
    expect(p.period_start).toBe(periodForDate('2027-01-12').start)
    expect(Number(p.total_hours)).toBe(27.75)
    expect(Number(p.gross_salary)).toBe(832.5)
    expect(Number(p.tax_amount)).toBe(99.9)
    expect(Number(p.net_salary)).toBe(732.6)
  })

  it('edit and delete entries recalculate the period', async () => {
    await A.sb.from('work_entries').update({ hours: 9 }).eq('work_date', '2027-01-13')
    await A.sb.from('work_entries').delete().eq('work_date', '2027-01-14')
    const { data: p } = await A.sb.from('pay_periods').select('total_hours, gross_salary').single()
    expect(Number(p!.total_hours)).toBe(21)
    expect(Number(p!.gross_salary)).toBe(630)
  })

  it('advances, partial payments and remaining balance', async () => {
    await A.sb.from('salary_payments').insert({ pay_period_id: periodId, amount: 200, payment_date: '2027-01-25', payment_type: 'advance' })
    await A.sb.from('salary_payments').insert({ pay_period_id: periodId, amount: 100.5, payment_date: '2027-02-01', payment_type: 'advance' })
    let { data: p } = await A.sb.from('pay_periods').select('*').single()
    // net = 630 - 75.60 = 554.40; paid 300.50; remaining 253.90
    expect(p.status).toBe('partially_paid')
    expect(Number(p.net_salary) - Number(p.paid_amount)).toBeCloseTo(253.9, 2)
    await A.sb.from('salary_payments').insert({ pay_period_id: periodId, amount: 253.9, payment_date: '2027-02-25', payment_type: 'salary' })
    ;({ data: p } = await A.sb.from('pay_periods').select('*').single())
    expect(p.status).toBe('paid')
  })

  it('finalized period keeps its rate after settings change', async () => {
    await A.sb.from('pay_periods').update({ is_finalized: true }).eq('id', periodId)
    await A.sb.from('user_settings').update({ hourly_rate: 50, tax_percentage: 20 }).eq('user_id', A.id)
    const { data: p } = await A.sb.from('pay_periods').select('*').single()
    expect(Number(p.hourly_rate_snapshot)).toBe(30)
    expect(Number(p.gross_salary)).toBe(630)
    const { error } = await A.sb.from('pay_periods').update({ hourly_rate_snapshot: 50 }).eq('id', periodId)
    expect(error).not.toBeNull()
  })

  it("user B cannot read, change or link to user A's data", async () => {
    for (const t of ['work_objects', 'work_entries', 'pay_periods', 'salary_payments']) {
      const { data } = await B.sb.from(t).select('*')
      expect(data, t).toEqual([])
    }
    const { data: profiles } = await B.sb.from('profiles').select('*')
    expect(profiles!.map((x) => x.id)).toEqual([B.id])

    await B.sb.from('work_entries').update({ hours: 1 }).eq('work_object_id', objA)
    await B.sb.from('work_objects').delete().eq('id', objA)
    await B.sb.from('user_settings').update({ hourly_rate: 1 }).eq('user_id', A.id)

    const ins = await B.sb.from('work_entries').insert({ work_object_id: objA, work_date: '2027-03-01', hours: 8 })
    expect(ins.error).not.toBeNull()
    const pay = await B.sb.from('salary_payments').insert({ pay_period_id: periodId, amount: 1, payment_date: '2027-03-01' })
    expect(pay.error).not.toBeNull()
    const spoof = await B.sb.from('work_objects').insert({ user_id: A.id, name: 'spoof' })
    expect(spoof.error?.code).toBe('42501')

    const { data: aEntries } = await A.sb.from('work_entries').select('hours')
    expect(aEntries!.some((e) => Number(e.hours) === 1)).toBe(false)
    const { data: aObj } = await A.sb.from('work_objects').select('id').eq('id', objA)
    expect(aObj).toHaveLength(1)
    const { data: aSet } = await A.sb.from('user_settings').select('hourly_rate').single()
    expect(Number(aSet!.hourly_rate)).toBe(50)
  })

  it('anonymous requests get nothing', async () => {
    const anon = client()
    const { data, error } = await anon.from('work_entries').select('*')
    expect(error !== null || (data ?? []).length === 0).toBe(true)
  })

  it('data persists across logout and a new login (another device)', async () => {
    await A.sb.auth.signOut()
    const other = client()
    const { error } = await other.auth.signInWithPassword({ email: A.email, password: A.password })
    expect(error).toBeNull()
    const { data } = await other.from('work_entries').select('id')
    expect(data).toHaveLength(3)
  })
})
