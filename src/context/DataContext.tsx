import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { localWrite } from '../lib/localWrites'
import * as api from '../services/api'
import { toAppError } from '../services/errors'
import { useAuth } from './AuthContext'
import { todayISO } from '../lib/dates'
import { emptyPeriodIds, isPlanEmpty, planRealign, planPayPeriodSync, type TaxSnapshot } from '../lib/payPeriodSync'
import { historyRow, manualHistoryRow, planTaxUpdates } from '../lib/taxSync'
import type { PeriodRule } from '../lib/periods'
import type { RateSource } from '../lib/stats'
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

interface DataState {
  loading: boolean
  error: string | null
  profile: Profile | null
  settings: UserSettings | null
  objects: WorkObject[]
  entries: WorkEntry[]
  periods: PayPeriod[]
  payments: SalaryPayment[]
  taxCalcs: TaxCalculationRow[]
  /** money taken out of the holiday pay fund */
  withdrawals: HolidayWithdrawal[]
  sickDays: SickDay[]
  rule: PeriodRule
  rateSource: RateSource
  currency: string
  today: string
  reload(): Promise<void>
  /** fetch everything again without the loading screen (the refresh button, returning to the app) */
  refresh(): Promise<void>
  // mutations: all throw AppError on failure, nothing is reported as saved unless the DB confirmed it
  addEntry(input: WorkEntryInput): Promise<void>
  editEntry(id: string, input: WorkEntryInput): Promise<void>
  removeEntry(id: string): Promise<void>
  /** hours read from a screenshot / pasted notes: creates the new objects, replaces chosen days, adds the rest */
  importEntries(input: ImportInput): Promise<{ added: number; replaced: number; objects: number }>
  addObject(input: WorkObjectInput): Promise<WorkObject>
  /** delete an object; its hours move to `moveTo` or are deleted with it */
  removeObject(id: string, moveTo: string | null): Promise<void>
  addWithdrawal(input: HolidayWithdrawalInput): Promise<void>
  removeWithdrawal(id: string): Promise<void>
  saveSickDays(rows: SickDayInput[]): Promise<void>
  removeSickDays(ids: string[]): Promise<void>
  editObject(id: string, input: Partial<WorkObjectInput> & { status?: WorkObject['status'] }): Promise<void>
  saveSettings(input: SettingsInput): Promise<void>
  saveProfile(fullName: string): Promise<void>
  addPayment(input: PaymentInput): Promise<void>
  editPayment(id: string, input: Omit<PaymentInput, 'pay_period_id'>): Promise<void>
  removePayment(id: string): Promise<void>
  setFinalized(id: string, finalized: boolean): Promise<void>
  correctSnapshot(period: PayPeriod, rate: number, tax: number): Promise<void>
  /** total black hours of a period (entered once when closing it) */
  setBlackHours(id: string, hours: number): Promise<void>
  /** edited period report, or null to use the generated one */
  saveReport(id: string, text: string | null): Promise<void>
  /** delete a period without payments; it is rebuilt from the entries with the current settings */
  removePeriod(id: string): Promise<void>
}

export interface ImportInput {
  newObjects: string[]
  rows: Array<{ work_date: string; hours: number; object: { id: string } | { newName: string }; replaceId?: string }>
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
  const [taxCalcs, setTaxCalcs] = useState<TaxCalculationRow[]>([])
  const [withdrawals, setWithdrawals] = useState<HolidayWithdrawal[]>([])
  const [sickDays, setSickDays] = useState<SickDay[]>([])
  const [today, setToday] = useState(() => todayISO())
  const syncing = useRef<Promise<void> | null>(null)

  // Keep "today" fresh when the tab stays open over midnight
  useEffect(() => {
    const id = setInterval(() => setToday(todayISO()), 60_000)
    return () => clearInterval(id)
  }, [])

  /** Create/finalize pay_periods rows, recompute tax breakdowns, then reload them. */
  const syncPeriods = useCallback(async (s: UserSettings, ents: WorkEntry[], storedIn: PayPeriod[]) => {
    const current0 = {
      hourlyRate: s.hourly_rate,
      taxPercentage: s.tax_percentage,
      currency: s.currency,
      rule: { startDay: s.period_start_day, paymentDay: s.payment_day },
      tax: taxSnapshotOf(s),
    }
    let stored = storedIn
    // the period rule changed: every period (closed ones and ones with payments too)
    // is rebuilt to the new rule in one transaction; payments and black hours move along
    const layout = planRealign(stored, ents, todayISO(), current0)
    if (layout) {
      try {
        await api.realignPeriods(stored.map((p) => p.id), layout)
      } catch (err) {
        // e.g. the database function is not installed yet: keep the periods as they are
        console.warn('Period rebuild skipped:', (err as Error).message)
      }
      stored = await api.listPeriods()
      setPayments(await api.listPayments())
    }
    // periods that hold nothing are removed
    const empty = emptyPeriodIds(stored, ents.map((e) => e.work_date), todayISO())
    if (empty.length) {
      await api.deleteRebuildablePeriods(empty)
      stored = await api.listPeriods()
    }
    const plan = planPayPeriodSync(
      ents.map((e) => e.work_date),
      todayISO(),
      current0,
      stored,
    )
    let current = stored
    if (!isPlanEmpty(plan)) {
      await api.applySyncPlan(plan)
      current = await api.listPeriods()
    }
    const taxPlan = planTaxUpdates(current, new Date().toISOString())
    if (taxPlan.length) {
      await api.applyTaxPatches(taxPlan)
      current = await api.listPeriods()
    }
    if (plan.finalize.length) {
      // record the frozen calculation of every period that was just closed
      await api.insertTaxHistory(current.filter((p) => plan.finalize.includes(p.id)).map((p) => snapshotRow(p, 'finalized')))
    }
    if (current !== storedIn) {
      setPeriods(current)
      if (layout || taxPlan.length || plan.finalize.length) setTaxCalcs(await api.listTaxCalculations())
    }
    return current
  }, [])

  const runSync = useCallback(
    async (s: UserSettings, ents: WorkEntry[], stored?: PayPeriod[]) => {
      // Serialize syncs so two quick edits cannot insert the same period twice.
      // When another sync ran before, re-read the periods it may have created.
      const prev = syncing.current
      const next = (prev ?? Promise.resolve())
        .catch(() => undefined)
        .then(() =>
          localWrite(async () => {
            const current = prev || !stored ? await api.listPeriods() : stored
            await syncPeriods(s, ents, current)
          }),
        )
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
      const [p, s, o, e, per, pay, calcs, wd, sick] = await Promise.all([
        api.getProfile(userId),
        api.getSettings(userId),
        api.listObjects(),
        api.listEntries(),
        api.listPeriods(),
        api.listPayments(),
        api.listTaxCalculations(),
        api.listHolidayWithdrawals(),
        api.listSickDays(),
      ])
      setWithdrawals(wd)
      setSickDays(sick)
      setProfile(p)
      setSettings(s)
      setObjects(o)
      setEntries(e)
      setPeriods(per)
      setPayments(pay)
      setTaxCalcs(calcs)
      await runSync(s, e, per)
    } catch (err) {
      setError(toAppError(err, 'Не вдалося завантажити дані').message)
    } finally {
      setLoading(false)
    }
  }, [userId, runSync])

  const refresh = useCallback(async () => {
    if (!userId) return
    const [p, s, o, e, per, pay, calcs, wd, sick] = await Promise.all([
      api.getProfile(userId),
      api.getSettings(userId),
      api.listObjects(),
      api.listEntries(),
      api.listPeriods(),
      api.listPayments(),
      api.listTaxCalculations(),
      api.listHolidayWithdrawals(),
      api.listSickDays(),
    ])
    setWithdrawals(wd)
    setSickDays(sick)
    setProfile(p)
    setSettings(s)
    setObjects(o)
    setEntries(e)
    setPeriods(per)
    setPayments(pay)
    setTaxCalcs(calcs)
    setError(null)
    await runSync(s, e, per)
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

  const raw = useMemo<DataState>(() => {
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
      taxCalcs,
      withdrawals,
      sickDays,
      rule,
      today,
      currency: settings?.currency ?? 'PLN',
      rateSource: {
        periods,
        hourlyRate: settings?.hourly_rate ?? 0,
        taxPercentage: settings?.tax_percentage ?? 0,
      },
      reload,
      refresh,
      async addEntry(input) {
        await api.createEntry(input)
        await refreshEntriesAndPeriods()
      },
      async editEntry(id, input) {
        await api.updateEntry(id, input)
        await refreshEntriesAndPeriods()
      },
      async importEntries(input) {
        const created = new Map<string, string>()
        for (const name of input.newObjects) {
          const o = await api.createObject({ name, address: null, description: null })
          created.set(name, o.id)
        }
        if (created.size) setObjects(await api.listObjects())
        const objectId = (o: ImportInput['rows'][number]['object']) => ('id' in o ? o.id : created.get(o.newName)!)
        const toEntry = (r: ImportInput['rows'][number]) => ({ work_date: r.work_date, work_object_id: objectId(r.object), hours: r.hours, comment: null })
        const replace = input.rows.filter((r) => r.replaceId)
        for (const r of replace) await api.updateEntry(r.replaceId!, toEntry(r))
        const add = input.rows.filter((r) => !r.replaceId)
        await api.createEntries(add.map(toEntry))
        await refreshEntriesAndPeriods()
        return { added: add.length, replaced: replace.length, objects: created.size }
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
      async addWithdrawal(input) {
        await api.createHolidayWithdrawal(input)
        setWithdrawals(await api.listHolidayWithdrawals())
      },
      async saveSickDays(rows) {
        await api.saveSickDays(rows)
        const [sick, per] = await Promise.all([api.listSickDays(), api.listPeriods()])
        setSickDays(sick)
        setPeriods(per)
      },
      async removeSickDays(ids) {
        await api.deleteSickDays(ids)
        const [sick, per] = await Promise.all([api.listSickDays(), api.listPeriods()])
        setSickDays(sick)
        setPeriods(per)
      },
      async removeWithdrawal(id) {
        await api.deleteHolidayWithdrawal(id)
        setWithdrawals(await api.listHolidayWithdrawals())
      },
      async removeObject(id, moveTo) {
        await api.deleteObject(id, moveTo)
        setObjects(await api.listObjects())
        await refreshEntriesAndPeriods()
      },
      async editObject(id, input) {
        const o = await api.updateObject(id, input)
        setObjects((list) => list.map((x) => (x.id === id ? o : x)))
      },
      async saveSettings(input) {
        if (!userId || !settings) return
        const s = await api.updateSettings(userId, input)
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
        // the payment history keeps the calculation that applied when the money was paid
        const per = (await api.listPeriods()).find((p) => p.id === input.pay_period_id)
        if (per) {
          await api.insertTaxHistory([snapshotRow(per, 'payment')])
          setTaxCalcs(await api.listTaxCalculations())
        }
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
        const per = await api.listPeriods()
        setPeriods(per)
        const p = per.find((x) => x.id === id)
        if (finalized && p) {
          await api.insertTaxHistory([snapshotRow(p, 'finalized')])
          setTaxCalcs(await api.listTaxCalculations())
        }
      },
      async correctSnapshot(period, rate, tax) {
        await api.updatePeriodSnapshot(period, rate, tax)
        setPeriods(await api.listPeriods())
      },
      async setBlackHours(id, hours) {
        await api.updatePeriodBlackHours(id, hours)
        setPeriods(await api.listPeriods())
      },
      async saveReport(id, text) {
        await api.updatePeriodReport(id, text)
        setPeriods(await api.listPeriods())
      },
      async removePeriod(id) {
        await api.deletePeriod(id)
        await refreshEntriesAndPeriods()
        setTaxCalcs(await api.listTaxCalculations())
      },
    }
  }, [loading, error, profile, settings, objects, entries, periods, payments, taxCalcs, withdrawals, sickDays, today, reload, refresh, refreshEntriesAndPeriods, refreshPaymentsAndPeriods, runSync, userId])
  // oxlint-disable-next-line react/refs -- false positive: the refs are read inside the async methods, not here
  const value = useMemo(() => withLocalWrites(raw), [raw])

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>
}

/** every mutation (and reload/refresh, which may sync periods) counts as this device's own write */
function withLocalWrites(v: DataState): DataState {
  const out = { ...v } as Record<string, unknown>
  for (const [k, fn] of Object.entries(v)) {
    if (typeof fn === 'function') out[k] = (...args: unknown[]) => localWrite(() => (fn as (...a: unknown[]) => Promise<unknown>)(...args))
  }
  return out as unknown as DataState
}

function taxSnapshotOf(s: UserSettings): TaxSnapshot {
  return {
    work_country: s.work_country,
    tax_residence: s.tax_residence,
    contract_type: s.contract_type,
    tax_year: s.tax_year,
    tax_params: s.tax_params ?? {},
    pay_basis: s.pay_basis,
    monthly_salary_snapshot: Number(s.monthly_salary) || 0,
  }
}

function snapshotRow(p: PayPeriod, reason: 'finalized' | 'payment') {
  return p.tax_breakdown && p.tax_status !== 'stale' ? historyRow(p, p.tax_breakdown, reason) : manualHistoryRow(p, reason)
}

// eslint-disable-next-line react-refresh/only-export-components
export function useData(): DataState {
  const ctx = useContext(DataContext)
  if (!ctx) throw new Error('useData must be used inside DataProvider')
  return ctx
}
