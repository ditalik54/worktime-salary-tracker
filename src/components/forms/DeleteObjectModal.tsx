import { useState } from 'react'
import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'
import { Select } from '../ui/Field'
import { useData } from '../../context/DataContext'
import { useToast } from '../../context/ToastContext'
import { formatHoursH } from '../../lib/format'
import { toScaled } from '../../lib/money'
import type { WorkObject } from '../../types/db'

/** Delete an object: hours are moved to another object or deleted with it (the person chooses). */
export function DeleteObjectModal({ object, onClose }: { object: WorkObject | null; onClose(): void }) {
  if (!object) return null
  return <DeleteObject object={object} onClose={onClose} />
}

function DeleteObject({ object, onClose }: { object: WorkObject; onClose(): void }) {
  const { objects, entries, removeObject } = useData()
  const toast = useToast()
  const own = entries.filter((e) => e.work_object_id === object.id)
  const hoursH = own.reduce((a, e) => a + toScaled(e.hours), 0)
  const others = objects.filter((o) => o.id !== object.id)
  const [mode, setMode] = useState<'move' | 'delete'>(own.length && others.length ? 'move' : 'delete')
  const [target, setTarget] = useState(others.find((o) => o.status === 'active')?.id ?? others[0]?.id ?? '')
  const [busy, setBusy] = useState(false)

  const confirm = async () => {
    setBusy(true)
    try {
      const to = own.length && mode === 'move' ? target : null
      await removeObject(object.id, to)
      toast.success(
        to
          ? `«${object.name}» видалено, ${formatHoursH(hoursH)} перенесено на «${others.find((o) => o.id === to)?.name}»`
          : `«${object.name}» видалено${own.length ? ` разом з ${formatHoursH(hoursH)}` : ''}`,
      )
      onClose()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      size="sm"
      title="Видалити об'єкт?"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Скасувати
          </Button>
          <Button variant="danger" loading={busy} onClick={confirm} disabled={mode === 'move' && !!own.length && !target}>
            {own.length && mode === 'move' ? 'Перенести і видалити' : 'Видалити'}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 text-sm">
        {own.length ? (
          <>
            <p>
              На «{object.name}» записано <b>{formatHoursH(hoursH)}</b> ({own.length} дн.). Що зробити з цими годинами?
            </p>
            {others.length > 0 && (
              <label className="flex items-start gap-2">
                <input type="radio" name="del-mode" checked={mode === 'move'} onChange={() => setMode('move')} className="mt-1" />
                <span className="grid flex-1 gap-2">
                  Перенести на інший об'єкт
                  {mode === 'move' && (
                    <Select aria-label="Перенести на" value={target} onChange={(e) => setTarget(e.target.value)}>
                      {others.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                          {o.status === 'archived' ? ' (архів)' : ''}
                        </option>
                      ))}
                    </Select>
                  )}
                </span>
              </label>
            )}
            <label className="flex items-start gap-2">
              <input type="radio" name="del-mode" checked={mode === 'delete'} onChange={() => setMode('delete')} className="mt-1" />
              <span>
                Видалити разом з годинами. <span className="text-danger">Цю дію не можна скасувати</span>, періоди й зарплата перерахуються.
              </span>
            </label>
          </>
        ) : (
          <p>На «{object.name}» немає записаних годин. Об'єкт буде видалено.</p>
        )}
        <p className="text-xs text-faint">Якщо роботу просто завершено, краще архівувати: історія залишиться.</p>
      </div>
    </Modal>
  )
}
