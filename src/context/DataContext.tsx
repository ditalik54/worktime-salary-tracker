import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import * as api from '../services/api'
import { toAppError } from '../services/errors'
import { useAuth } from './AuthContext'
import { todayISO } from '../lib/dates'
import { isPlanEmpty, planPayPeriodSync } from '../lib/payPeriodSync'
import type { PeriodRule } from '../lib/periods'
import type { RateSource } from '../lib/stats'
import type {
  PayPeriod,
  PaymentInput,
  Profile,
  SalaryPayment,
  SettingsInput,
  UserSettings,
  WorkEntry,
  WorkEntryInput,
  WorkObject,
  WorkObjectInput,
} from '../types/db'

interface DataState {
  loading: boolean
  error: string | null
  profile: Profile | null
  settings: UserSettings | null
  objects: WorkObject[]
  entries: WorkEntry[]
  periods: PayPeriod[]
  payments: SalaryPayment[]
  rule: PeriodRule
  rateSource: RateSource
  currency: string
  today: string
  reload(): Promise<void>
  // mutations: all throw AppError on failure, nothing is reported as saved unless the DB confirmed it
  addEntry(input: WorkEntryInput): Promise<void>
  editEntry(id: string, input: WorkEntryInput): Promise<void>
  removeEntry(id: string): Promise<void>
  addObject(input: WorkObjectInput): Promise<WorkObject>
  editObject(id: string, input: Partial<WorkObjectInput> & { status?: WorkObject['status'] }): Promise<void>
  saveSettings(input: SettingsInput): Promise<void>
  saveProfile(fullName: string): Promise<void>
  addPayment(input: PaymentInput): Promise<void>
  editPayment(id: string, input: Omit<PaymentInput, 'pay_period_id'>): Promise<void>
  removePayment(id: string): Promise<void>
  setFinalized(id: string, finalized: boolean): Promise<void>
  correctSnapshot(period: PayPeriod, rate: number, tax: number): Promise<void>
}

const DataContext = createContext<DataState | null>(null)

export function DataProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const userId = user?.id
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [settings, setSettings] = useState<UserSettings | null>(null)
  const [objects, setObjects] = useState<WorkObject[]>([])
  const [entries, setEntries] = useState<WorkEntry[]>([])
  const [periods, setPeriods] = useState<PayPeriod[]>([])
  const [payments, setPayments] = useState<SalaryPayment[]>([])
  const [today, setToday] = useState(() => todayISO())
  const syncing = useRef<Promise<void> | null>(null)

  // Keep "today" fresh when the tab stays open over midnight
  useEffect(() => {
    const id = setInterval(() => setToday(todayISO()), 60_000)
    return () => clearInterval(id)
  }, [])

  /** Create/finalize pay_periods rows, then reload them. */
  const syncPeriods = useCallback(async (s: UserSettings, ents: WorkEntry[], stored: PayPeriod[]) => {
    const plan = planPayPeriodSync(
      ents.map((e) => e.work_date),
      todayISO(),
      {
        hourlyRate: s.hourly_rate,
        taxPercentage: s.tax_percentage,
        currency: s.currency,
        rule: { startDay: s.period_start_day, paymentDay: s.payment_day },
      },
      stored,
    )
    if (isPlanEmpty(plan)) return stored
    await api.applySyncPlan(plan)
    const fresh = await api.listPeriods()
    setPeriods(fresh)
    return fresh
  }, [])

  const runSync = useCallback(
    async (s: UserSettings, ents: WorkEntry[], stored?: PayPeriod[]) => {
      // Serialize syncs so two quick edits cannot insert the same period twice.
      // When another sync ran before, re-read the periods it may have created.
      const prev = syncing.current
      const next = (prev ?? Promise.resolve())
        .catch(() => undefined)
        .then(async () => {
          const current = prev || !stored ? await api.listPeriods() : stored
          await syncPeriods(s, ents, current)
        })
      syncing.current = next
      try {
        await next
      } finally {
        if (syncing.current === next) syncing.current = null
      }
    },
    [syncPeriods],
  )

  const reload = useCallback(async () => {
    if (!userId) return
    setLoading(true)
    setError(null)
    try {
      const [p, s, o, e, per, pay] = await Promise.all([
        api.getProfile(userId),
        api.getSettings(userId),
        api.listObjects(),
        api.listEntries(),
        api.listPeriods(),
        api.listPayments(),
      ])
      setProfile(p)
      setSettings(s)
      setObjects(o)
      setEntries(e)
      setPeriods(per)
      setPayments(pay)
      await runSync(s, e, per)
    } catch (err) {
      setError(toAppError(err, 'Не вдалося завантажити дані').message)
    } finally {
      setLoading(false)
    }
  }, [userId, runSync])

  // Initial load from Supabase. DataProvider is only mounted for a signed-in user
  // and unmounts on logout, so no state from one account can leak into another.
  useEffect(() => {
    // eslint-disable-next-line react/set-state-in-effect -- fetching external data is what this effect is for
    void reload()
  }, [reload])

  const refreshEntriesAndPeriods = useCallback(async () => {
    const e = await api.listEntries()
    setEntries(e)
    const per = await api.listPeriods()
    setPeriods(per)
    if (settings) await runSync(settings, e, per)
  }, [settings, runSync])

  const refreshPaymentsAndPeriods = useCallback(async () => {
    const [pay, per] = await Promise.all([api.listPayments(), api.listPeriods()])
    setPayments(pay)
    setPeriods(per)
  }, [])

  const value = useMemo<DataState>(() => {
    const rule: PeriodRule = settings
      ? { startDay: settings.period_start_day, paymentDay: settings.payment_day }
      : { startDay: 10, paymentDay: 25 }
    return {
      loading,
      error,
      profile,
      settings,
      objects,
      entries,
      periods,
      payments,
      rule,
      today,
      currency: settings?.currency ?? 'PLN',
      rateSource: {
        periods,
        hourlyRate: settings?.hourly_rate ?? 0,
        taxPercentage: settings?.tax_percentage ?? 0,
      },
      reload,
      async addEntry(input) {
        await api.createEntry(input)
        await refreshEntriesAndPeriods()
      },
      async editEntry(id, input) {
        await api.updateEntry(id, input)
        await refreshEntriesAndPeriods()
      },
      async removeEntry(id) {
        await api.deleteEntry(id)
        await refreshEntriesAndPeriods()
      },
      async addObject(input) {
        const o = await api.createObject(input)
        setObjects((list) => [...list, o])
        return o
      },
      async editObject(id, input) {
        const o = await api.updateObject(id, input)
        setObjects((list) => list.map((x) => (x.id === id ? o : x)))
      },
      async saveSettings(input) {
        if (!userId || !settings) return
        const ruleChanged = input.period_start_day !== settings.period_start_day || input.payment_day !== settings.payment_day
        const s = await api.updateSettings(userId, input)
        if (ruleChanged) await api.deleteOpenUnpaidPeriods()
        setSettings(s)
        const per = await api.listPeriods()
        setPeriods(per)
        await runSync(s, entries, per)
      },
      async saveProfile(fullName) {
        if (!userId) return
        setProfile(await api.upsertProfile(userId, fullName))
      },
      async addPayment(input) {
        await api.createPayment(input)
        await refreshPaymentsAndPeriods()
      },
      async editPayment(id, input) {
        await api.updatePayment(id, input)
        await refreshPaymentsAndPeriods()
      },
      async removePayment(id) {
        await api.deletePayment(id)
        await refreshPaymentsAndPeriods()
      },
      async setFinalized(id, finalized) {
        await api.setPeriodFinalized(id, finalized)
        setPeriods(await api.listPeriods())
      },
      async correctSnapshot(period, rate, tax) {
        await api.updatePeriodSnapshot(period, rate, tax)
        setPeriods(await api.listPeriods())
      },
    }
  }, [loading, error, profile, settings, objects, entries, periods, payments, today, reload, refreshEntriesAndPeriods, refreshPaymentsAndPeriods, runSync, userId])

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useData(): DataState {
  const ctx = useContext(DataContext)
  if (!ctx) throw new Error('useData must be used inside DataProvider')
  return ctx
}
