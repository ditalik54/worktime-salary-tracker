import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { LogOut, Menu, Plus, RefreshCw, X } from 'lucide-react'
import { isOffline } from '../../lib/supabase'
import { localWriteState } from '../../lib/localWrites'
import * as api from '../../services/api'
import { NAV } from './nav'
import { Logo } from './Logo'
import { QuickAddContext } from './QuickAdd'
import { EntryFormModal } from '../forms/EntryFormModal'
import { useAuth } from '../../context/AuthContext'
import { useData } from '../../context/DataContext'
import { useToast } from '../../context/ToastContext'
import { Button } from '../ui/Button'
import { cn } from '../ui/cn'
import type { WorkEntry } from '../../types/db'

export function AppLayout() {
  const { user, signOut } = useAuth()
  const { profile, refresh } = useData()
  const toast = useToast()
  const location = useLocation()
  const [entryOpen, setEntryOpen] = useState(false)
  const [editing, setEditing] = useState<WorkEntry | null>(null)
  const [defaults, setDefaults] = useState<{ work_date?: string; work_object_id?: string }>({})
  const [menuOpen, setMenuOpen] = useState(false)
  const [menuPath, setMenuPath] = useState(location.pathname)

  // close the mobile menu on navigation
  if (menuPath !== location.pathname) {
    setMenuPath(location.pathname)
    if (menuOpen) setMenuOpen(false)
  }

  const openEntry = useCallback((entry?: WorkEntry | null, d?: { work_date?: string; work_object_id?: string }) => {
    setEditing(entry ?? null)
    setDefaults(d ?? {})
    setEntryOpen(true)
  }, [])
  const quickAdd = useMemo(() => ({ openEntry }), [openEntry])

  const name = profile?.full_name || user?.email || ''
  const initials = (profile?.full_name || user?.email || '?')
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]!.toUpperCase())
    .join('')

  const [refreshing, setRefreshing] = useState(false)
  // full-screen banner, closed with a tap (once per browser session)
  const [banner, setBanner] = useState(() => sessionStorage.getItem('banner-closed') !== '1')
  const closeBanner = () => {
    sessionStorage.setItem('banner-closed', '1')
    setBanner(false)
  }
  const [stale, setStale] = useState(false)
  const baseline = useRef<string | null>(null)
  const baseVersion = useRef(-1)
  const lastRefresh = useRef(0)

  const doRefresh = useCallback(async (manual: boolean) => {
    if (isOffline) return
    lastRefresh.current = Date.now()
    if (manual) setRefreshing(true)
    setStale(false)
    baseline.current = null
    try {
      // a newer version of the site was published: load it (the data comes with it)
      if (await hasNewVersion()) {
        window.location.reload()
        return
      }
      await refresh()
      if (manual) toast.success('Дані оновлено')
    } catch (e) {
      if (manual) toast.error((e as Error).message)
    } finally {
      if (manual) setRefreshing(false)
    }
  }, [refresh, toast])

  // coming back to the app (iPhone home-screen app, another tab): fetch fresh data
  useEffect(() => {
    if (isOffline) return
    lastRefresh.current = Date.now() // the data was just loaded
    const onShow = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastRefresh.current > 30_000) void doRefresh(false)
    }
    document.addEventListener('visibilitychange', onShow)
    return () => {
      document.removeEventListener('visibilitychange', onShow)
    }
  }, [doRefresh])

  // another device changed the data: offer a refresh (checked every 2 s while the page is visible)
  useEffect(() => {
    if (isOffline) return
    let stopped = false
    let running = false
    const tick = async () => {
      if (stopped || running || document.visibilityState !== 'visible') return
      const before = localWriteState()
      if (before.busy) return
      running = true
      try {
        const fp = await api.getDataFingerprint()
        if (fp === null) {
          stopped = true // the database does not offer change detection yet
          return
        }
        const after = localWriteState()
        if (stopped || after.busy || after.version !== before.version) return
        // our own write (or the first check): the screen already shows this state
        if (baseline.current === null || before.version !== baseVersion.current) {
          baseline.current = fp
          baseVersion.current = before.version
          return
        }
        if (fp !== baseline.current) setStale(true)
      } catch {
        // offline for a moment: try again on the next tick
      } finally {
        running = false
      }
    }
    const id = window.setInterval(() => void tick(), 2000)
    return () => {
      stopped = true
      window.clearInterval(id)
    }
  }, [])

  const logout = async () => {
    try {
      await signOut()
    } catch (e) {
      toast.error((e as Error).message)
    }
  }

  const linkCls = ({ isActive }: { isActive: boolean }) =>
    cn(
      'group flex h-9 items-center gap-3 rounded-md px-2.5 text-[14px] font-medium transition-colors',
      isActive ? 'bg-surface-2 text-fg shadow-[inset_2px_0_0_var(--accent)]' : 'text-muted hover:bg-surface-2/60 hover:text-fg',
    )

  const bottom = [NAV[0], NAV[1], NAV[5]]

  return (
    <QuickAddContext.Provider value={quickAdd}>
      <div className="min-h-dvh md:pl-[72px] lg:pl-64">
        {/* Desktop / tablet sidebar */}
        <aside className="fixed inset-y-0 left-0 z-30 hidden w-[72px] flex-col border-r border-line bg-surface px-3 py-4 md:flex lg:w-64">
          <div className="px-1.5 pt-1 pb-6">
            <div className="lg:hidden">
              <Logo compact />
            </div>
            <div className="hidden lg:block">
              <Logo />
            </div>
          </div>
          <Button className="mb-4 w-full lg:justify-start" onClick={() => openEntry()} aria-label="Додати години" icon={<Plus className="size-4" />}>
            <span className="hidden lg:inline">Додати години</span>
          </Button>
          <nav className="flex flex-1 flex-col gap-0.5" aria-label="Головна навігація">
            {NAV.map((item) => (
              <NavLink key={item.to} to={item.to} end={item.to === '/'} className={linkCls} title={item.label}>
                <item.icon className="size-[18px] shrink-0" />
                <span className="hidden truncate lg:inline">{item.label}</span>
              </NavLink>
            ))}
          </nav>
          <div className="mt-4 flex items-center gap-3 rounded-md border border-line p-2">
            <div className="grid size-8 shrink-0 place-items-center rounded-full border border-line-strong text-[11px] font-semibold text-muted">{initials}</div>
            <div className="hidden min-w-0 flex-1 lg:block">
              <p className="truncate text-[13px] font-medium">{name}</p>
              {profile?.full_name && !isOffline && <p className="truncate text-[11px] text-faint">{user?.email}</p>}
            </div>
            {!isOffline && <button onClick={logout} className="hidden rounded-md p-1.5 text-muted hover:bg-surface-3 hover:text-fg lg:block" aria-label="Вийти" title="Вийти">
              <LogOut className="size-4" />
            </button>}
          </div>
        </aside>

        {/* Mobile top bar */}
        <header className="sticky top-0 z-30 flex h-[calc(3.5rem+env(safe-area-inset-top))] items-center justify-between border-b border-line bg-bg/95 px-4 pt-[env(safe-area-inset-top)] backdrop-blur-sm md:hidden">
          <Logo className="text-[28px]" />
          <button
            onClick={() => setMenuOpen(true)}
            className="-mr-2 grid size-10 place-items-center rounded-md text-muted hover:text-fg"
            aria-label="Відкрити меню"
            aria-expanded={menuOpen}
          >
            <Menu className="size-5" />
          </button>
        </header>

        <main className="mx-auto w-full max-w-[1240px] px-4 pt-5 pb-28 min-[390px]:px-5 sm:px-6 md:pt-8 md:pb-12 lg:px-10">
          <Outlet />
        </main>

        {banner && (
          <button
            onClick={closeBanner}
            aria-label="Закрити напис"
            className="animate-fade-in fixed inset-0 z-[60] flex flex-col items-center justify-center gap-6 bg-bg px-4"
          >
            <span className="text-center text-[22vw] leading-none font-black tracking-tight text-accent md:text-[16vw]">ЮРА L0X</span>
            <span className="text-sm text-faint">Торкніться, щоб закрити</span>
          </button>
        )}

        {stale && (
          <div
            role="status"
            className="animate-fade-in fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 flex justify-center px-4 md:bottom-6 md:pl-[72px] lg:pl-64"
          >
            <div className="flex items-center gap-1 rounded-full border border-line-strong bg-surface py-1 pr-1 pl-4 shadow-[0_8px_28px_rgb(0_0_0/0.28)]">
              <span className="text-[13px] text-muted">Є нові дані</span>
              <button
                onClick={() => void doRefresh(true)}
                disabled={refreshing}
                className="ml-2 flex h-9 items-center gap-2 rounded-full bg-accent px-4 text-[13px] font-semibold text-accent-fg disabled:opacity-70"
              >
                <RefreshCw className={cn('size-4', refreshing && 'animate-spin')} />
                Оновити
              </button>
              <button onClick={() => setStale(false)} className="grid size-9 place-items-center rounded-full text-muted hover:text-fg" aria-label="Сховати">
                <X className="size-4" />
              </button>
            </div>
          </div>
        )}

        {/* Mobile bottom navigation */}
        <nav
          aria-label="Навігація"
          className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
        >
          {bottom.slice(0, 2).map((item) => (
            <BottomLink key={item.to} {...item} />
          ))}
          <div className="grid place-items-center">
            <button
              onClick={() => openEntry()}
              className="grid size-11 place-items-center rounded-lg bg-accent text-accent-fg"
              aria-label="Додати години"
            >
              <Plus className="size-5" />
            </button>
          </div>
          <BottomLink {...bottom[2]} />
          <button onClick={() => setMenuOpen(true)} className="flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium text-muted">
            <Menu className="size-5" />
            Більше
          </button>
        </nav>

        {/* Mobile menu sheet */}
        {menuOpen && (
          <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Меню">
            <div className="animate-fade-in absolute inset-0 bg-black/60" onClick={() => setMenuOpen(false)} />
            <div className="animate-pop-in absolute inset-x-0 bottom-0 rounded-t-xl border-t border-line-strong bg-surface p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
              <div className="mb-3 flex items-center justify-between">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{name}</p>
                  {profile?.full_name && <p className="truncate text-xs text-faint">{user?.email}</p>}
                </div>
                <button onClick={() => setMenuOpen(false)} className="grid size-10 place-items-center rounded-md text-muted" aria-label="Закрити меню">
                  <X className="size-5" />
                </button>
              </div>
              <nav className="grid grid-cols-2 gap-2">
                {NAV.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    className={({ isActive }) =>
                      cn(
                        'flex h-12 items-center gap-3 rounded-md border px-3 text-sm font-medium',
                        isActive ? 'border-accent/40 bg-accent-soft text-fg' : 'border-line bg-surface-2 text-muted',
                      )
                    }
                  >
                    <item.icon className="size-[18px]" />
                    {item.label}
                  </NavLink>
                ))}
                {!isOffline && (
                  <button onClick={logout} className="flex h-12 items-center gap-3 rounded-md border border-line bg-surface-2 px-3 text-sm font-medium text-danger">
                    <LogOut className="size-[18px]" />
                    Вийти
                  </button>
                )}
              </nav>
            </div>
          </div>
        )}
      </div>
      <EntryFormModal open={entryOpen} entry={editing} defaults={defaults} onClose={() => setEntryOpen(false)} />
    </QuickAddContext.Provider>
  )
}

function BottomLink({ to, short, icon: Icon }: { to: string; short: string; icon: (typeof NAV)[number]['icon'] }) {
  return (
    <NavLink
      to={to}
      end={to === '/'}
      className={({ isActive }) => cn('flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium', isActive ? 'text-accent' : 'text-muted')}
    >
      <Icon className="size-5" />
      {short}
    </NavLink>
  )
}

/** true when the published index.html points at a different app bundle than the one running now */
async function hasNewVersion(): Promise<boolean> {
  const current = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/"]')?.getAttribute('src')
  if (!current) return false
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}index.html?t=${Date.now()}`, { cache: 'no-store' })
    if (!res.ok) return false
    const html = await res.text()
    const m = html.match(/<script[^>]+type="module"[^>]+src="([^"]+)"/)
    return !!m && m[1] !== current
  } catch {
    return false
  }
}
