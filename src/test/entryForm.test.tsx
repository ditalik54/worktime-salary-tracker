import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { WorkEntry, WorkObject } from '../types/db'

const addEntry = vi.fn()
const editEntry = vi.fn()
const objects: WorkObject[] = [
  { id: 'A', user_id: 'u', name: 'Object A', address: null, description: null, status: 'active', created_at: '2027-01-01' },
  { id: 'B', user_id: 'u', name: 'Object B', address: null, description: null, status: 'active', created_at: '2027-01-01' },
  { id: 'Z', user_id: 'u', name: 'Old site', address: null, description: null, status: 'archived', created_at: '2026-01-01' },
]
const entries: WorkEntry[] = [
  { id: 'e1', user_id: 'u', work_object_id: 'A', work_date: '2027-01-12', hours: 8, comment: null, created_at: '', updated_at: '' },
]

vi.mock('../lib/supabase', () => ({ isSupabaseConfigured: true, isOffline: false, supabase: {} }))
vi.mock('../context/DataContext', () => ({
  useData: () => ({ objects, entries, today: '2027-01-13', addEntry, editEntry, addObject: vi.fn() }),
}))

import { EntryFormModal } from '../components/forms/EntryFormModal'
import { ToastProvider } from '../context/ToastContext'

const renderForm = (entry: WorkEntry | null = null) =>
  render(
    <ToastProvider>
      <EntryFormModal open entry={entry} onClose={vi.fn()} />
    </ToastProvider>,
  )

describe('EntryFormModal', () => {
  beforeEach(() => {
    addEntry.mockReset()
    editEntry.mockReset()
  })

  it('creates an entry with decimal hours (comma accepted)', async () => {
    addEntry.mockResolvedValue(undefined)
    renderForm()
    await userEvent.type(screen.getByLabelText(/^Години/), '7,5')
    await userEvent.click(screen.getByRole('button', { name: 'Зберегти' }))
    await waitFor(() => expect(addEntry).toHaveBeenCalled()).catch((e) => { console.log('DOM:', document.body.textContent); throw e })
    expect(addEntry).toHaveBeenCalledWith({ work_date: '2027-01-13', work_object_id: 'A', hours: 7.5, comment: null })
    expect(await screen.findByText(/Збережено: 7,5 год/)).toBeInTheDocument()
  })

  it('one entry per day: picking a recorded day in the calendar opens it for editing', async () => {
    editEntry.mockResolvedValue(undefined)
    renderForm()
    await userEvent.click(screen.getByLabelText(/^Дата/))
    const day = screen.getByRole('button', { name: /^12\.01\.2027, записано: 8 год · Object A/ })
    expect(day).toHaveAttribute('data-marked')
    await userEvent.click(day)
    expect(screen.getByText('Редагувати запис')).toBeInTheDocument()
    const hours = screen.getByLabelText(/^Години/) as HTMLInputElement
    expect(hours.value).toBe('8')
    await userEvent.clear(hours)
    await userEvent.type(hours, '9')
    await userEvent.click(screen.getByRole('button', { name: 'Зберегти зміни' }))
    await waitFor(() => expect(editEntry).toHaveBeenCalledWith('e1', expect.objectContaining({ hours: 9, work_date: '2027-01-12' })))
    expect(addEntry).not.toHaveBeenCalled()
  })

  it('rejects zero and non-numeric hours without calling the database', async () => {
    renderForm()
    const hours = screen.getByLabelText(/^Години/)
    await userEvent.type(hours, '0')
    await userEvent.click(screen.getByRole('button', { name: 'Зберегти' }))
    expect(await screen.findByText('Кількість годин має бути більшою за нуль')).toBeInTheDocument()
    await userEvent.clear(hours)
    await userEvent.type(hours, 'abc')
    await userEvent.click(screen.getByRole('button', { name: 'Зберегти' }))
    expect(await screen.findByText(/Введіть число/)).toBeInTheDocument()
    expect(addEntry).not.toHaveBeenCalled()
  })

  it('does not offer archived objects for new entries', () => {
    renderForm()
    expect(screen.queryByRole('option', { name: /Old site/ })).not.toBeInTheDocument()
  })

  it('edits an existing entry', async () => {
    editEntry.mockResolvedValue(undefined)
    renderForm(entries[0])
    const hours = screen.getByLabelText(/^Години/)
    expect(hours).toHaveValue('8')
    await userEvent.clear(hours)
    await userEvent.type(hours, '8.25')
    await userEvent.click(screen.getByRole('button', { name: 'Зберегти зміни' }))
    await waitFor(() => expect(editEntry).toHaveBeenCalled()).catch((e) => { console.log('DBG', (screen.getByLabelText(/^Години/) as HTMLInputElement).value, [...document.querySelectorAll('[role=alert]')].map(x=>x.textContent)); throw e })
    expect(editEntry).toHaveBeenCalledWith('e1', expect.objectContaining({ hours: 8.25 }))
  })

  it('prevents duplicate submissions while saving', async () => {
    let resolve: () => void = () => undefined
    addEntry.mockImplementation(() => new Promise<void>((r) => (resolve = r)))
    renderForm()
    await userEvent.type(screen.getByLabelText(/^Години/), '8')
    const form = document.getElementById('entry-form') as HTMLFormElement
    form.requestSubmit()
    form.requestSubmit()
    form.requestSubmit()
    resolve()
    await waitFor(() => expect(addEntry).toHaveBeenCalledTimes(1))
  })

  it('reports a database failure and does not claim the entry was saved', async () => {
    addEntry.mockRejectedValue(new Error("Немає з'єднання з базою даних. Дані НЕ збережено."))
    renderForm()
    await userEvent.type(screen.getByLabelText(/^Години/), '8')
    await userEvent.click(screen.getByRole('button', { name: 'Зберегти' }))
    expect(await screen.findByText(/Дані НЕ збережено/)).toBeInTheDocument()
    expect(screen.queryByText(/Збережено:/)).not.toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
})
