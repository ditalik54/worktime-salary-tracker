import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { createLocalClient } from '../offline/localClient'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
// Public client key: either the new "publishable" key (sb_publishable_...) or the legacy "anon" key.
// NEVER put the service_role / secret key here: everything with the VITE_ prefix ends up in the browser.
const key = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? import.meta.env.VITE_SUPABASE_ANON_KEY) as string | undefined

/** Offline build (Android app): the database lives on the device, no Supabase at all. */
export const isOffline = import.meta.env.VITE_OFFLINE === '1'

export const isSupabaseConfigured = isOffline || Boolean(url && key)

if (key && /service_role|sb_secret_/.test(key + atobSafe(key))) {
  throw new Error('A Supabase secret/service_role key was supplied to the frontend. Use the publishable (anon) key.')
}

function atobSafe(k: string): string {
  try {
    const part = k.split('.')[1]
    return part ? atob(part.replace(/-/g, '+').replace(/_/g, '/')) : ''
  } catch {
    return ''
  }
}

export const supabase: SupabaseClient = isOffline
  ? (createLocalClient() as unknown as SupabaseClient)
  : createClient(url ?? 'http://localhost:54321', key ?? 'missing-key', {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
