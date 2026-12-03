import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'

export type ThemePref = 'dark' | 'light' | 'system'
const KEY = 'wt-theme' // LocalStorage is used only for this non-sensitive preference

interface ThemeState {
  theme: ThemePref
  resolved: 'dark' | 'light'
  setTheme(t: ThemePref): void
}

const ThemeContext = createContext<ThemeState | null>(null)

function readPref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY)
    if (v === 'dark' || v === 'light' || v === 'system') return v
  } catch {
    /* storage unavailable */
  }
  return 'dark'
}

function systemTheme(): 'dark' | 'light' {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemePref>(readPref)
  const [sys, setSys] = useState<'dark' | 'light'>(systemTheme)
  const resolved = theme === 'system' ? sys : theme

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: light)')
    if (!mq) return
    const fn = () => setSys(mq.matches ? 'light' : 'dark')
    mq.addEventListener('change', fn)
    return () => mq.removeEventListener('change', fn)
  }, [])

  useEffect(() => {
    document.documentElement.classList.toggle('light', resolved === 'light')
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', resolved === 'light' ? '#f6f7fb' : '#0b0d12')
  }, [resolved])

  const setTheme = useCallback((t: ThemePref) => {
    setThemeState(t)
    try {
      localStorage.setItem(KEY, t)
    } catch {
      /* ignore */
    }
  }, [])

  return <ThemeContext.Provider value={{ theme, resolved, setTheme }}>{children}</ThemeContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useTheme(): ThemeState {
  const ctx = useContext(ThemeContext)
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider')
  return ctx
}
