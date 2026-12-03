/** Minimal in-memory stand-in for the supabase-js client used by UI tests. */
import { vi } from 'vitest'

export interface FakeState {
  session: null | { user: { id: string; email: string } }
  tables: Record<string, unknown[]>
}

export function makeFakeSupabase(state: FakeState) {
  const from = vi.fn((table: string) => {
    let rows = () => state.tables[table] ?? []
    const result = () => ({ data: rows(), error: null })
    const builder: Record<string, unknown> = {}
    const chain = () => builder
    for (const m of ['select', 'order', 'range', 'eq', 'in', 'update', 'delete', 'upsert']) builder[m] = vi.fn(chain)
    builder.insert = vi.fn((v: unknown) => {
      const list = Array.isArray(v) ? v : [v]
      state.tables[table] = [...rows(), ...list.map((x, i) => ({ id: `${table}-${rows().length + i}`, ...(x as object) }))]
      const inserted = list
      rows = () => inserted
      return builder
    })
    builder.maybeSingle = vi.fn(async () => ({ data: rows()[0] ?? null, error: null }))
    builder.single = vi.fn(async () => ({ data: rows()[0] ?? null, error: null }))
    builder.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => Promise.resolve(result()).then(resolve, reject)
    return builder
  })
  return {
    from,
    auth: {
      getSession: vi.fn(async () => ({ data: { session: state.session } })),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      signInWithPassword: vi.fn(),
      signOut: vi.fn(),
    },
  }
}
