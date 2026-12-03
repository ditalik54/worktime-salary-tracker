export function ConfigMissing() {
  return (
    <div className="grid min-h-dvh place-items-center px-4">
      <div className="max-w-lg rounded-2xl border border-line bg-surface p-8 shadow-card">
        <h1 className="text-lg font-semibold">Supabase не налаштовано</h1>
        <p className="mt-2 text-sm text-muted">
          Додайте змінні середовища <code className="rounded bg-surface-2 px-1.5 py-0.5 text-fg">VITE_SUPABASE_URL</code> і{' '}
          <code className="rounded bg-surface-2 px-1.5 py-0.5 text-fg">VITE_SUPABASE_PUBLISHABLE_KEY</code> (або <code className="rounded bg-surface-2 px-1.5 py-0.5 text-fg">VITE_SUPABASE_ANON_KEY</code>) у файл{' '}
          <code className="rounded bg-surface-2 px-1.5 py-0.5 text-fg">.env.local</code> або в налаштування Vercel, потім перезапустіть збірку.
        </p>
        <p className="mt-3 text-sm text-muted">Покрокова інструкція — у docs/SUPABASE_SETUP.md.</p>
      </div>
    </div>
  )
}
