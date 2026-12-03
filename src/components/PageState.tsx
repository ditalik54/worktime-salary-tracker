import type { ReactNode } from 'react'
import { useData } from '../context/DataContext'
import { ErrorState, Skeleton } from './ui/Feedback'

/** Shows a skeleton while the first load runs, and an error with retry if it failed. */
export function PageState({ children }: { children: ReactNode }) {
  const { loading, error, reload, settings } = useData()
  if (error) return <ErrorState message={error} onRetry={() => void reload()} />
  if (loading && !settings)
    return (
      <div className="grid gap-4" aria-busy="true" aria-label="Завантаження">
        <Skeleton className="h-8 w-48" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 rounded-2xl" />
          ))}
        </div>
        <Skeleton className="h-72 rounded-2xl" />
      </div>
    )
  return <>{children}</>
}
