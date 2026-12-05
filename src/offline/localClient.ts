/**
 * On-device database for the offline (Android) build.
 *
 * The cloud version talks to Supabase (Postgres + PostgREST). Here the very same
 * Postgres schema, triggers and functions (supabase/migrations) run inside the app
 * with PGlite (Postgres compiled to WebAssembly), stored in the phone's IndexedDB.
 * `createLocalClient` imitates the small part of the supabase-js API that
 * src/services/api.ts and the auth context use, so the rest of the app is unchanged.
 */
import { PGlite, types } from '@electric-sql/pglite'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import prelude from './prelude.sql?raw'

export const LOCAL_USER_ID = '00000000-0000-4000-8000-000000000001'

const MIGRATIONS = import.meta.glob('../../supabase/migrations/*.sql', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

type Row = Record<string, unknown>
interface PgError {
  message: string
  code?: string
  details?: string
  hint?: string
}
interface Result<T = unknown> {
  data: T | null
  error: PgError | null
  count?: number | null
}

const iso = (v: string) => {
  const d = new Date(v.replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00'))
  return Number.isNaN(d.getTime()) ? v : d.toISOString()
}

let dbPromise: Promise<PGlite> | null = null

/** Open (and on first start create) the database, then apply any new migrations. */
export function openLocalDb(dataDir = 'idb://worktime'): Promise<PGlite> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await PGlite.create({
        dataDir,
        relaxedDurability: true,
        extensions: { btree_gist },
        // keep the same JSON shapes PostgREST gives the cloud version
        parsers: {
          [types.DATE]: (v: string) => v,
          [types.TIMESTAMPTZ]: (v: string) => iso(v),
          [types.TIMESTAMP]: (v: string) => iso(v),
          [types.NUMERIC]: (v: string) => Number(v),
          [types.INT8]: (v: string) => Number(v),
        },
      })
      await db.exec(`create table if not exists public._local_migrations (name text primary key, applied_at timestamptz not null default now())`)
      const done = new Set((await db.query<{ name: string }>('select name from public._local_migrations')).rows.map((r) => r.name))
      const names = Object.keys(MIGRATIONS).sort()
      if (!done.has('prelude')) {
        await db.exec(prelude)
        await db.query(`insert into public._local_migrations(name) values ('prelude')`)
      }
      for (const path of names) {
        const name = path.split('/').pop()!
        if (done.has(name)) continue
        await db.transaction(async (tx) => {
          await tx.exec(MIGRATIONS[path])
          await tx.query('insert into public._local_migrations(name) values ($1)', [name])
        })
      }
      await db.exec(`set app.local_user = '${LOCAL_USER_ID}'`)
      try {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
        if (tz) await db.query(`select set_config('timezone', $1, false)`, [tz])
      } catch {
        /* unknown zone name: stay on UTC */
      }
      const exists = await db.query('select 1 from auth.users where id = $1', [LOCAL_USER_ID])
      if (!exists.rows.length) {
        // the auth.users trigger creates the profile and default settings, as in the cloud
        await db.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, '', '{"full_name": ""}'::jsonb)`, [LOCAL_USER_ID])
      }
      return db
    })()
    dbPromise.catch(() => {
      dbPromise = null
    })
  }
  return dbPromise
}

const q = (ident: string) => `"${ident.replace(/"/g, '""')}"`
// objects (jsonb) and arrays of objects (jsonb) go as JSON text; arrays of plain values stay Postgres arrays
const toParam = (v: unknown) =>
  v !== null && typeof v === 'object' && !(v instanceof Date) && (!Array.isArray(v) || v.some((x) => x !== null && typeof x === 'object')) ? JSON.stringify(v) : v

function toError(e: unknown): PgError {
  const err = e as { message?: string; code?: string; detail?: string; hint?: string }
  return { message: err?.message ?? String(e), code: err?.code, details: err?.detail, hint: err?.hint }
}

type Filter = { sql: (n: () => string) => string; params: unknown[] }

class Query<T = Row[]> implements PromiseLike<Result<T>> {
  private op: 'select' | 'insert' | 'update' | 'delete' | 'upsert' = 'select'
  private columns = '*'
  private returning = false
  private values: Row[] = []
  private patch: Row = {}
  private onConflict = ''
  private filters: Filter[] = []
  private orders: string[] = []
  private from_: number | null = null
  private to_: number | null = null
  private single_: 'one' | 'maybe' | null = null

  private readonly table: string
  constructor(table: string) {
    this.table = table
  }

  select(columns = '*') {
    if (this.op === 'select') this.columns = columns
    else this.returning = true
    if (this.op !== 'select') this.columns = columns
    return this
  }
  insert(v: Row | Row[]) {
    this.op = 'insert'
    this.values = Array.isArray(v) ? v : [v]
    return this
  }
  upsert(v: Row | Row[], opts?: { onConflict?: string }) {
    this.op = 'upsert'
    this.values = Array.isArray(v) ? v : [v]
    this.onConflict = opts?.onConflict ?? 'id'
    return this
  }
  update(v: Row) {
    this.op = 'update'
    this.patch = v
    return this
  }
  delete() {
    this.op = 'delete'
    return this
  }
  eq(col: string, val: unknown) {
    this.filters.push({ sql: (n) => `${q(col)} = ${n()}`, params: [toParam(val)] })
    return this
  }
  neq(col: string, val: unknown) {
    this.filters.push({ sql: (n) => `${q(col)} is distinct from ${n()}`, params: [toParam(val)] })
    return this
  }
  in(col: string, vals: unknown[]) {
    this.filters.push({ sql: (n) => `${q(col)}::text = any(${n()}::text[])`, params: [vals.map((v) => String(v))] })
    return this
  }
  is(col: string, val: null | boolean) {
    this.filters.push({ sql: () => `${q(col)} is ${val === null ? 'null' : val ? 'true' : 'false'}`, params: [] })
    return this
  }
  gte(col: string, val: unknown) {
    this.filters.push({ sql: (n) => `${q(col)} >= ${n()}`, params: [val] })
    return this
  }
  lte(col: string, val: unknown) {
    this.filters.push({ sql: (n) => `${q(col)} <= ${n()}`, params: [val] })
    return this
  }
  order(col: string, opts?: { ascending?: boolean }) {
    this.orders.push(`${q(col)} ${opts?.ascending === false ? 'desc' : 'asc'}`)
    return this
  }
  range(from: number, to: number) {
    this.from_ = from
    this.to_ = to
    return this
  }
  limit(n: number) {
    this.from_ = this.from_ ?? 0
    this.to_ = (this.from_ ?? 0) + n - 1
    return this
  }
  single() {
    this.single_ = 'one'
    return this as unknown as Query<Row>
  }
  maybeSingle() {
    this.single_ = 'maybe'
    return this as unknown as Query<Row | null>
  }

  private cols() {
    return this.columns === '*' ? '*' : this.columns.split(',').map((c) => q(c.trim())).join(', ')
  }

  private build(): { sql: string; params: unknown[] } {
    const params: unknown[] = []
    const next = () => `$${params.length + 1}`
    const push = (v: unknown) => {
      const p = next()
      params.push(toParam(v))
      return p
    }
    const where = () => {
      if (!this.filters.length) return ''
      const parts = this.filters.map((f) => {
        let i = 0
        return f.sql(() => push(f.params[i++]))
      })
      return ` where ${parts.join(' and ')}`
    }
    const ret = this.returning ? ` returning ${this.cols()}` : ''
    const t = `public.${q(this.table)}`
    switch (this.op) {
      case 'select': {
        let sql = `select ${this.cols()} from ${t}${where()}`
        if (this.orders.length) sql += ` order by ${this.orders.join(', ')}`
        if (this.to_ !== null) sql += ` limit ${this.to_ - (this.from_ ?? 0) + 1} offset ${this.from_ ?? 0}`
        return { sql, params }
      }
      case 'insert':
      case 'upsert': {
        const keys = [...new Set(this.values.flatMap((v) => Object.keys(v)))]
        const rows = this.values.map((v) => `(${keys.map((k) => (k in v ? push(v[k]) : 'default')).join(', ')})`)
        let sql = `insert into ${t} (${keys.map(q).join(', ')}) values ${rows.join(', ')}`
        if (this.op === 'upsert') {
          const conflict = this.onConflict.split(',').map((c) => c.trim())
          const upd = keys.filter((k) => !conflict.includes(k))
          sql += ` on conflict (${conflict.map(q).join(', ')}) do ${upd.length ? `update set ${upd.map((k) => `${q(k)} = excluded.${q(k)}`).join(', ')}` : 'nothing'}`
        }
        return { sql: sql + ret, params }
      }
      case 'update': {
        const sets = Object.entries(this.patch).map(([k, v]) => `${q(k)} = ${push(v)}`)
        return { sql: `update ${t} set ${sets.join(', ')}${where()}${ret}`, params }
      }
      case 'delete':
        return { sql: `delete from ${t}${where()}${ret}`, params }
    }
  }

  async run(): Promise<Result<T>> {
    try {
      const db = await openLocalDb()
      const { sql, params } = this.build()
      const res = await db.query<Row>(sql, params)
      let rows: Row[] | null = this.op === 'select' || this.returning ? res.rows : null
      if (this.single_) {
        if (!rows || rows.length === 0) {
          if (this.single_ === 'maybe') return { data: null, error: null }
          return { data: null, error: { message: 'JSON object requested, multiple (or no) rows returned', code: 'PGRST116' } }
        }
        if (rows.length > 1) return { data: null, error: { message: 'JSON object requested, multiple (or no) rows returned', code: 'PGRST116' } }
        return { data: rows[0] as T, error: null }
      }
      if (rows === null) rows = null
      return { data: rows as T, error: null, count: res.affectedRows ?? null }
    } catch (e) {
      return { data: null, error: toError(e) }
    }
  }

  then<R1 = Result<T>, R2 = never>(ok?: ((v: Result<T>) => R1 | PromiseLike<R1>) | null, fail?: ((e: unknown) => R2 | PromiseLike<R2>) | null): PromiseLike<R1 | R2> {
    return this.run().then(ok, fail)
  }
}

const localUser = {
  id: LOCAL_USER_ID,
  aud: 'authenticated',
  role: 'authenticated',
  email: '',
  app_metadata: {},
  user_metadata: {},
  created_at: '2026-01-01T00:00:00Z',
}
const localSession = {
  access_token: 'local',
  refresh_token: 'local',
  expires_in: 10 ** 9,
  expires_at: 2 ** 31,
  token_type: 'bearer',
  user: localUser,
}

const noAuth = async () => ({ data: { user: localUser, session: localSession }, error: null })

export function createLocalClient() {
  return {
    from: (table: string) => new Query(table),
    async rpc(fn: string, args: Record<string, unknown> = {}) {
      try {
        const db = await openLocalDb()
        const keys = Object.keys(args)
        const sql = `select public.${q(fn)}(${keys.map((k, i) => `${q(k)} => $${i + 1}`).join(', ')}) as result`
        const res = await db.query<{ result: unknown }>(sql, keys.map((k) => toParam(args[k])))
        return { data: res.rows[0]?.result ?? null, error: null }
      } catch (e) {
        return { data: null, error: toError(e) }
      }
    },
    auth: {
      async getSession() {
        await openLocalDb()
        return { data: { session: localSession }, error: null }
      },
      onAuthStateChange() {
        return { data: { subscription: { unsubscribe() {} } } }
      },
      signInWithPassword: noAuth,
      signUp: noAuth,
      signOut: async () => ({ error: null }),
      resetPasswordForEmail: async () => ({ data: {}, error: null }),
      updateUser: noAuth,
      getUser: noAuth,
    },
  }
}
