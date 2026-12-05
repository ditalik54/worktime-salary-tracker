import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { FakeState } from './fakeSupabase'

const state = vi.hoisted(() => ({ session: null, tables: {} }) as FakeState)
vi.mock("../lib/supabase", async () => ({ isSupabaseConfigured: true, isOffline: false, supabase: (await import("./fakeSupabase")).makeFakeSupabase(state) }))

// Recharts needs a sized container; jsdom has none
vi.mock('recharts', async (orig) => {
  const mod = await orig<typeof import('recharts')>()
  return { ...mod, ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div style={{ width: 600, height: 300 }}>{children}</div> }
})

import { AppRoutes } from '../App'
import { AuthProvider } from '../context/AuthContext'
import { ToastProvider } from '../context/ToastContext'

function renderAt(path: string) {
  return render(
    <ToastProvider>
      <AuthProvider>
        <MemoryRouter initialEntries={[path]}>
          <AppRoutes />
        </MemoryRouter>
      </AuthProvider>
    </ToastProvider>,
  )
}

describe('protected routes', () => {
  beforeEach(() => {
    state.session = null
    state.tables = {}
  })

  it.each(['/', '/time', '/objects', '/salary', '/statistics', '/payments', '/settings'])('redirects an anonymous visitor from %s to login', async (path) => {
    renderAt(path)
    expect(await screen.findByRole('heading', { name: 'Вхід' })).toBeInTheDocument()
    expect(screen.queryByText('Панель')).not.toBeInTheDocument()
  })

  it('shows the dashboard to a signed-in user, built from database rows', async () => {
    state.session = { user: { id: 'u1', email: 'u1@example.com' } }
    state.tables = {
      profiles: [{ id: 'u1', full_name: 'Віталій Тест', created_at: '' }],
      user_settings: [{ id: 's', user_id: 'u1', hourly_rate: 30, tax_percentage: 12, currency: 'PLN', payment_day: 25, period_start_day: 10 }],
      work_objects: [],
      work_entries: [],
      pay_periods: [],
      salary_payments: [],
    }
    renderAt('/')
    expect(await screen.findByRole('heading', { name: 'Вітаю, Віталій' })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /Додати години/ }).length).toBeGreaterThan(0)
    // the sync created the current pay period in the database
    expect(state.tables.pay_periods.length).toBe(1)
  })
})
