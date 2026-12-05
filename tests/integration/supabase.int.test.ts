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
import { planPayPeriodSync, planRealign } from '../../src/lib/payPeriodSync'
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

  it('creates objects and entries (several objects, decimal hours, one entry per day)', async () => {
    const { data: o1, error } = await A.sb.from('work_objects').insert({ name: 'Object A' }).select().single()
    expect(error).toBeNull()
    objA = o1.id
    const { data: o2 } = await A.sb.from('work_objects').insert({ name: 'Object B' }).select().single()
    const { error: e2 } = await A.sb.from('work_entries').insert([
      { work_object_id: objA, work_date: '2027-01-12', hours: 8 },
      { work_object_id: o2.id, work_date: '2027-01-11', hours: 4 },
      { work_object_id: objA, work_date: '2027-01-13', hours: 7.5 },
      { work_object_id: o2.id, work_date: '2027-01-14', hours: 8.25 },
    ])
    expect(e2).toBeNull()
    const dup = await A.sb.from('work_entries').insert({ work_object_id: o2.id, work_date: '2027-01-12', hours: 4 })
    expect(dup.error?.code).toBe('23505')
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

run('Supabase integration — countries, currencies and tax engine', () => {
  let U: Awaited<ReturnType<typeof newUser>>
  let V: Awaited<ReturnType<typeof newUser>>
  let periodId = ''

  beforeAll(async () => {
    U = await newUser('tax-user')
    V = await newUser('tax-other')
  })

  it('signed-in users read the reference data', async () => {
    const { data: countries } = await U.sb.from('countries').select('code, default_currency')
    expect(countries).toHaveLength(50)
    expect(countries!.find((c) => c.code === 'BG')?.default_currency).toBe('EUR')
    const { data: rules } = await U.sb.from('tax_rules').select('rule_version, support_status')
    expect(rules!.map((r) => r.rule_version).sort()).toContain('PL-UOP-2026.1')
  })

  it('anonymous visitors cannot read tax rules', async () => {
    const { data, error } = await client().from('tax_rules').select('*')
    expect(error ?? (data?.length === 0 ? 'empty' : null)).toBeTruthy()
  })

  it('tax settings persist and stay separate (work country, residence, currency)', async () => {
    const { error } = await U.sb
      .from('user_settings')
      .update({ work_country: 'PL', tax_residence: 'PL', currency: 'PLN', contract_type: 'employment', tax_params: { pit2: true }, hourly_rate: 30, calc_mode: 'net' })
      .eq('user_id', U.id)
    expect(error).toBeNull()
    const { data: s } = await U.sb.from('user_settings').select('*').single()
    expect(s).toMatchObject({ work_country: 'PL', contract_type: 'employment', calc_mode: 'net', tax_params: { pit2: true } })
    const bad = await U.sb.from('user_settings').update({ currency: 'XYZ' }).eq('user_id', U.id)
    expect(bad.error).not.toBeNull()
  })

  it('engine period: breakdown stored, net = gross − employee deductions, history saved', async () => {
    const { data: o } = await U.sb.from('work_objects').insert({ name: 'Budowa', hourly_rate: 31.4 }).select().single()
    // 153 h × 31,40 zł = 4 804,20 zł
    const rows = [24, 24, 24, 24, 24, 24, 9].map((hours, i) => ({ work_object_id: o.id, work_date: `2026-05-${12 + i}`, hours }))
    const ins = await U.sb.from('work_entries').insert(rows)
    expect(ins.error).toBeNull()
    const { data: p, error } = await U.sb
      .from('pay_periods')
      .insert({ period_start: '2026-05-10', period_end: '2026-06-09', payment_date: '2026-06-25', hourly_rate_snapshot: 30, tax_percentage_snapshot: 0, currency: 'PLN', work_country: 'PL', tax_residence: 'PL', contract_type: 'employment', tax_params: { pit2: true } })
      .select()
      .single()
    expect(error).toBeNull()
    expect(Number(p.gross_salary)).toBe(4804.2)
    expect(p.tax_status).toBe('stale')
    periodId = p.id
    const { planTaxUpdates } = await import('../../src/lib/taxSync')
    const plan = planTaxUpdates([p], new Date().toISOString())
    expect(plan).toHaveLength(1)
    const up = await U.sb.from('pay_periods').update(plan[0].patch).eq('id', p.id).select().single()
    expect(up.error).toBeNull()
    expect(up.data.tax_status).toBe('full')
    expect(Number(up.data.net_salary)).toBeCloseTo(Number(up.data.gross_salary) - Number(up.data.tax_amount), 2)
    expect(up.data.tax_rule_version).toBe('PL-UOP-2026.1')
    const hist = await U.sb.from('tax_calculations').insert(plan[0].history!).select().single()
    expect(hist.error).toBeNull()
    expect(Number(hist.data.employer_total)).toBeGreaterThan(0)
  })

  it('finalized period keeps its rule version; history is append-only', async () => {
    await U.sb.from('pay_periods').update({ is_finalized: true }).eq('id', periodId)
    const change = await U.sb.from('pay_periods').update({ tax_rule_version: 'PL-UOP-2099.1' }).eq('id', periodId)
    expect(change.error).not.toBeNull()
    const del = await U.sb.from('tax_calculations').delete().eq('pay_period_id', periodId).select()
    expect(del.error ?? (del.data?.length === 0 ? 'nothing deleted' : null)).toBeTruthy()
    const { data } = await U.sb.from('tax_calculations').select('id').eq('pay_period_id', periodId)
    expect(data).toHaveLength(1)
  })

  it("another user cannot see or attach to someone else's tax data", async () => {
    const { data } = await V.sb.from('tax_calculations').select('*')
    expect(data).toHaveLength(0)
    const { data: s } = await V.sb.from('user_settings').select('*')
    expect(s).toHaveLength(1)
    const ins = await V.sb.from('tax_calculations').insert({
      pay_period_id: periodId, reason: 'period', work_country: 'PL', tax_residence: 'PL', contract_type: 'employment', currency: 'PLN', status: 'full', gross: 1, total_deductions: 0, net: 1, breakdown: {},
    })
    expect(ins.error).not.toBeNull()
  })
})

run('Supabase integration — black hours, period report, Swedish holiday pay', () => {
  let U: Awaited<ReturnType<typeof newUser>>
  let V: Awaited<ReturnType<typeof newUser>>
  let seId = ''

  beforeAll(async () => {
    U = await newUser('black-user')
    V = await newUser('black-other')
  })

  it('Swedish period: holiday pay 13 % kept apart, black hours taken out of the official hours, -30 % then +13 %', async () => {
    const { data: o } = await U.sb.from('work_objects').insert({ name: '7380 Vargen' }).select().single()
    await U.sb.from('work_entries').insert([{ work_object_id: o.id, work_date: '2027-03-12', hours: 10 }])
    const { data: p, error } = await U.sb
      .from('pay_periods')
      .insert({ period_start: '2027-03-10', period_end: '2027-04-09', payment_date: '2027-04-25', hourly_rate_snapshot: 200, tax_percentage_snapshot: 20, currency: 'SEK', work_country: 'SE', tax_residence: 'SE', contract_type: 'manual' })
      .select()
      .single()
    expect(error).toBeNull()
    seId = p.id
    expect(Number(p.holiday_pay)).toBe(260)
    const up = await U.sb.from('pay_periods').update({ black_hours: 5 }).eq('id', seId).select().single()
    expect(up.error).toBeNull()
    expect(Number(up.data.total_hours)).toBe(10)
    expect(Number(up.data.official_hours)).toBe(5)
    expect(Number(up.data.gross_salary)).toBe(1000)
    expect(Number(up.data.tax_amount)).toBe(200)
    expect(Number(up.data.black_pay)).toBe(1000)
    expect(Number(up.data.black_tax)).toBe(300)
    expect(Number(up.data.black_holiday_pay)).toBe(91)
    expect(Number(up.data.actual_total)).toBe(800 + 791)
  })

  it('edited report text is saved and can be reset', async () => {
    const t = await U.sb.from('pay_periods').update({ report_text: '10.03.27–09.04.27\nTim 7380 Vargen — 10' }).eq('id', seId).select('report_text').single()
    expect(t.data?.report_text).toContain('Vargen')
    const r = await U.sb.from('pay_periods').update({ report_text: null }).eq('id', seId).select('report_text').single()
    expect(r.data?.report_text).toBeNull()
  })

  it('another user cannot read or change black hours', async () => {
    const { data } = await V.sb.from('pay_periods').select('id').eq('id', seId)
    expect(data).toHaveLength(0)
    await V.sb.from('pay_periods').update({ black_hours: 99 }).eq('id', seId)
    const { data: mine } = await U.sb.from('pay_periods').select('black_hours').eq('id', seId).single()
    expect(Number(mine!.black_hours)).toBe(5)
  })
})

run('Supabase integration — deleting a pay period', () => {
  it('a period without payments is deleted and rebuilt; one with payments is kept', async () => {
    const U = await newUser('delete-user')
    const { data: o } = await U.sb.from('work_objects').insert({ name: 'STC' }).select().single()
    await U.sb.from('work_entries').insert([{ work_object_id: o.id, work_date: '2027-03-12', hours: 8 }])
    const ins = await U.sb.from('pay_periods').insert({ period_start: '2027-03-01', period_end: '2027-03-31', payment_date: '2027-04-15', hourly_rate_snapshot: 100, tax_percentage_snapshot: 0, currency: 'SEK', is_finalized: true }).select().single()
    expect(ins.error).toBeNull()
    // the same query the app sends (api.deletePeriod)
    const del = await U.sb.from('pay_periods').delete().eq('id', ins.data.id).eq('paid_amount', 0).select('id')
    expect(del.data).toHaveLength(1)
    const { data: entries } = await U.sb.from('work_entries').select('id')
    expect(entries).toHaveLength(1)

    const p2 = await U.sb.from('pay_periods').insert({ period_start: '2027-03-10', period_end: '2027-04-09', payment_date: '2027-04-25', hourly_rate_snapshot: 100, tax_percentage_snapshot: 0, currency: 'SEK' }).select().single()
    await U.sb.from('salary_payments').insert({ pay_period_id: p2.data.id, amount: 100, payment_date: '2027-04-25' })
    const blocked = await U.sb.from('pay_periods').delete().eq('id', p2.data.id).eq('paid_amount', 0).select('id')
    expect(blocked.data).toHaveLength(0)
    const { data: still } = await U.sb.from('pay_periods').select('id').eq('id', p2.data.id)
    expect(still).toHaveLength(1)
  })
})

run('Supabase integration — period rule changed', () => {
  it('all periods, paid and closed ones too, follow the new rule; payments move along', async () => {
    const U = await newUser('realign-user')
    const { data: o } = await U.sb.from('work_objects').insert({ name: 'Mineral' }).select().single()
    const days = ['2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08']
    await U.sb.from('work_entries').insert(days.map((d) => ({ work_object_id: o.id, work_date: d, hours: 12 })))
    const base = { hourly_rate_snapshot: 2600, tax_percentage_snapshot: 0, currency: 'SEK', is_finalized: true }
    const { data: olds } = await U.sb.from('pay_periods').insert([
      { ...base, period_start: '2026-11-01', period_end: '2026-11-30', payment_date: '2026-12-15' },
      { ...base, period_start: '2026-12-01', period_end: '2026-12-09', payment_date: '2026-12-25' },
    ]).select()
    await U.sb.from('salary_payments').insert([
      { pay_period_id: olds![0].id, amount: 104832, payment_date: '2026-12-05' },
      { pay_period_id: olds![1].id, amount: 12, payment_date: '2026-12-05' },
    ])
    const { data: stored } = await U.sb.from('pay_periods').select('*')
    const { data: ents } = await U.sb.from('work_entries').select('work_date, hours')
    const layout = planRealign(stored!, ents!, '2026-12-05', { hourlyRate: 2600, taxPercentage: 0, currency: 'SEK', rule: { startDay: 10, paymentDay: 25 } })!
    const res = await U.sb.rpc('realign_pay_periods', { p_expected: stored!.map((p) => p.id), p_periods: layout })
    expect(res.error).toBeNull()
    const { data: now } = await U.sb.from('pay_periods').select('period_start, period_end, payment_date, total_hours, paid_amount').order('period_start')
    expect(now!.map((p) => [p.period_start, p.period_end, p.payment_date, Number(p.total_hours), Number(p.paid_amount)])).toEqual([
      ['2026-10-10', '2026-11-09', '2026-11-25', 60, 104832],
      ['2026-11-10', '2026-12-09', '2026-12-25', 0, 12],
    ])
    const { data: pays } = await U.sb.from('salary_payments').select('id')
    expect(pays).toHaveLength(2)
  })
})
