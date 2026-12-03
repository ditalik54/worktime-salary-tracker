import { createContext, useContext } from 'react'
import type { WorkEntry } from '../../types/db'

export interface QuickAddApi {
  /** open the entry form; pass an entry to edit it, or defaults for a new one */
  openEntry(entry?: WorkEntry | null, defaults?: { work_date?: string; work_object_id?: string }): void
}

export const QuickAddContext = createContext<QuickAddApi>({ openEntry: () => undefined })
export const useQuickAdd = () => useContext(QuickAddContext)
