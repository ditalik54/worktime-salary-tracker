import { useMemo, useRef, useState } from 'react'
import { ImageUp } from 'lucide-react'
import { Modal } from '../ui/Modal'
import { Button } from '../ui/Button'
import { Input, Select, Textarea } from '../ui/Field'
import { Badge } from '../ui/Badge'
import { useData } from '../../context/DataContext'
import { useToast } from '../../context/ToastContext'
import { normName, parseHoursText, resolveObjectNames, type ObjectRef } from '../../lib/importHours'
import { recognizeImage } from '../../lib/ocr'
import { formatDate, formatHours } from '../../lib/format'
import { cn } from '../ui/cn'

/** select value: "e:<object id>" existing object, "n:<name>" new object, "" not chosen */
type Choice = string

interface Props {
  open: boolean
  onClose(): void
}

export function ImportHoursModal(props: Props) {
  if (!props.open) return null
  return <ImportHours {...props} />
}

function ImportHours({ open, onClose }: Props) {
  const { objects, entries, today, importEntries } = useData()
  const toast = useToast()
  const [text, setText] = useState('')
  const [ocr, setOcr] = useState<{ busy: boolean; progress: number; error?: string }>({ busy: false, progress: 0 })
  const [choice, setChoice] = useState<Record<string, Choice>>({})
  const [replace, setReplace] = useState<Record<string, boolean>>({})
  const [skip, setSkip] = useState<Record<string, boolean>>({})
  const [rename, setRename] = useState<Record<string, string>>({})
  const [bulkPicked, setBulk] = useState<Choice | null>(null)
  /** a name read from the screenshot that matches no object: '' = create it, 'e:<id>' = add to that existing object */
  const [mapNew, setMapNew] = useState<Record<string, Choice>>({})
  const [saving, setSaving] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const parsed = useMemo(() => parseHoursText(text, today), [text, today])
  const refs = useMemo(() => resolveObjectNames(parsed.map((p) => p.object), objects), [parsed, objects])
  const newNames = useMemo(() => [...new Set([...refs.values()].filter((r): r is Extract<ObjectRef, { kind: 'new' }> => r.kind === 'new').map((r) => r.name))], [refs])
  const objName = (id: string) => objects.find((o) => o.id === id)?.name ?? '—'
  // rows without an object go to the object you worked on last, unless you pick another
  const lastObjectId = useMemo(() => {
    const active = new Set(objects.filter((o) => o.status === 'active').map((o) => o.id))
    return [...entries].sort((a, b) => (a.work_date < b.work_date ? 1 : -1)).find((e) => active.has(e.work_object_id))?.work_object_id ?? objects.find((o) => o.status === 'active')?.id
  }, [entries, objects])
  const bulk: Choice = bulkPicked ?? (lastObjectId ? `e:${lastObjectId}` : '')
  const detectedNew = useMemo(() => newNames.filter((n) => parsed.some((p) => p.object && refs.get(p.object)?.kind === 'new' && (refs.get(p.object) as { name: string }).name === n)), [newNames, parsed, refs])

  const rows = useMemo(() => {
    const seen = new Set<string>()
    return parsed.map((p) => {
      const key = `${p.line}:${p.raw}`
      const ref = p.object ? refs.get(p.object) : undefined
      const auto: Choice = ref?.kind === 'existing' ? `e:${ref.id}` : ref?.kind === 'new' ? `n:${ref.name}` : ''
      const first = choice[key] ?? (auto || bulk)
      const picked = first.startsWith('n:') && mapNew[first.slice(2)] ? mapNew[first.slice(2)] : first
      let error = p.error
      // one entry per day and object: the same day on another object is a separate entry
      const dayKey = `${p.date}|${picked}`
      if (!error && p.date && picked && seen.has(dayKey)) error = 'Цей день на цьому об\'єкті вже є вище у списку'
      if (p.date && !p.error && picked) seen.add(dayKey)
      const existing = p.date && picked.startsWith('e:') ? entries.find((e) => e.work_date === p.date && `e:${e.work_object_id}` === picked) : undefined
      const sameAsExisting =
        !!existing && Number(existing.hours) === p.hours && picked === `e:${existing.work_object_id}`
      return { ...p, key, picked, error, existing, sameAsExisting }
    })
  }, [parsed, refs, choice, bulk, mapNew, entries])

  const plan = rows.map((r) => {
    if (r.error || skip[r.key]) return { r, action: 'skip' as const }
    if (r.sameAsExisting) return { r, action: 'same' as const }
    if (!r.picked) return { r, action: 'ask' as const }
    if (r.existing) return { r, action: replace[r.key] ? ('replace' as const) : ('keep' as const) }
    return { r, action: 'add' as const }
  })
  const count = (a: string) => plan.filter((x) => x.action === a).length
  const toAsk = count('ask')
  const doable = count('add') + count('replace')
  const usedNew = newNames.filter((n) => plan.some((x) => (x.action === 'add' || x.action === 'replace') && x.r.picked === `n:${n}`))
  const finalName = (n: string) => (rename[n] ?? n).trim()

  const onFile = async (files: FileList | null) => {
    if (!files?.length) return
    setOcr({ busy: true, progress: 0 })
    try {
      let all = ''
      for (const f of Array.from(files)) {
        const t = await recognizeImage(f, (p) => setOcr({ busy: true, progress: p }))
        all += (all ? '\n' : '') + t
      }
      setText((cur) => (cur.trim() ? cur.trimEnd() + '\n' : '') + all.trim())
      setOcr({ busy: false, progress: 1 })
    } catch (e) {
      setOcr({ busy: false, progress: 0, error: `Не вдалося розпізнати зображення: ${(e as Error).message}. Можна вставити текст вручну.` })
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const submit = async () => {
    if (toAsk || !doable || usedNew.some((n) => !finalName(n))) return
    setSaving(true)
    try {
      const res = await importEntries({
        newObjects: usedNew.map(finalName).filter((n, i, a) => a.indexOf(n) === i),
        rows: plan
          .filter((x) => x.action === 'add' || x.action === 'replace')
          .map(({ r, action }) => ({
            work_date: r.date!,
            hours: r.hours!,
            object: r.picked.startsWith('e:') ? { id: r.picked.slice(2) } : { newName: finalName(r.picked.slice(2)) },
            replaceId: action === 'replace' ? r.existing!.id : undefined,
          })),
      })
      toast.success(
        `Імпортовано: додано ${res.added}${res.replaced ? `, замінено ${res.replaced}` : ''}${res.objects ? `, нових об'єктів ${res.objects}` : ''}`,
      )
      onClose()
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  const options = (
    <>
      <option value="">Куди записати?</option>
      {objects
        .filter((o) => o.status === 'active')
        .map((o) => (
          <option key={o.id} value={`e:${o.id}`}>
            {o.name}
          </option>
        ))}
      {newNames.map((n) => (
        <option key={n} value={`n:${n}`}>
          {finalName(n) || n} (новий)
        </option>
      ))}
    </>
  )
  const noObjectRows = rows.filter((r) => !r.object && !r.error).length

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={saving}
      size="lg"
      title="Години зі скріншота"
      description="Завантажте скріншот нотаток або вставте текст: один рядок на день, наприклад «10.11.26 11 Tim 7430 Lagmanen»"
      footer={
        <>
          <span className="mr-auto text-xs text-muted" aria-live="polite">
            {rows.length
              ? `Додати ${count('add')} · замінити ${count('replace')} · пропустити ${count('skip') + count('keep') + count('same')}${toAsk ? ` · без об'єкта ${toAsk}` : ''}`
              : 'Рядків з датами ще немає'}
          </span>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Скасувати
          </Button>
          <Button onClick={submit} loading={saving} disabled={!!toAsk || !doable || ocr.busy}>
            Імпортувати
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <input ref={fileRef} type="file" accept="image/*" multiple className="hidden" aria-label="Скріншот" onChange={(e) => onFile(e.target.files)} />
          <Button variant="secondary" icon={<ImageUp className="size-4" />} onClick={() => fileRef.current?.click()} loading={ocr.busy}>
            Завантажити скріншот
          </Button>
          {ocr.busy && <span className="text-xs text-muted">Розпізнаю текст… {Math.round(ocr.progress * 100)}% (перший раз довше)</span>}
          {ocr.error && <span role="alert" className="text-xs text-danger">{ocr.error}</span>}
        </div>
        <Textarea
          label="Текст"
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={'10.11.26. 11 Tim 7430 Lagmanen\n11.11.26. 11 tim 7430 Lagmanen'}
          hint="Розпізнаний текст можна виправити тут, таблиця нижче оновиться"
        />

        {noObjectRows > 0 && (
          <Select
            label={`Рядки без об'єкта (${noObjectRows}): записати до`}
            value={bulk}
            onChange={(e) => setBulk(e.target.value)}
            hint={bulkPicked === null && bulk ? "Вибрано об'єкт, з яким ви працювали останнім. Можна змінити тут або в кожному рядку" : undefined}
          >
            {options}
          </Select>
        )}

        {detectedNew.length > 0 && (
          <div className="grid gap-3 rounded-md border border-line bg-surface-2/50 p-3">
            <div>
              <p className="text-sm font-medium">На скріншоті є об'єкти, яких у вас немає</p>
              <p className="text-xs text-muted">Створіть новий об'єкт або додайте ці години до існуючого (наприклад, якщо назву розпізнано з помилкою)</p>
            </div>
            {detectedNew.map((n) => (
              <div key={n} className="grid gap-2 sm:grid-cols-2">
                <Select aria-label={`Що зробити з «${n}»`} label={`«${n}»`} value={mapNew[n] ?? ''} onChange={(e) => setMapNew((s) => ({ ...s, [n]: e.target.value }))}>
                  <option value="">Створити новий об'єкт</option>
                  {objects
                    .filter((o) => o.status === 'active')
                    .map((o) => (
                      <option key={o.id} value={`e:${o.id}`}>
                        Додати до: {o.name}
                      </option>
                    ))}
                </Select>
                {!mapNew[n] && (
                  <Input label="Назва нового об'єкта" aria-label={`Назва нового об'єкта ${n}`} value={rename[n] ?? n} onChange={(e) => setRename((s) => ({ ...s, [n]: e.target.value }))} error={finalName(n) ? undefined : 'Вкажіть назву'} />
                )}
              </div>
            ))}
          </div>
        )}

        {rows.length > 0 && (
          <div className="overflow-x-auto rounded-md border border-line">
            <table className="tabular w-full min-w-[560px] text-sm">
              <thead className="bg-surface-2 text-left text-xs text-muted">
                <tr>
                  <th className="px-3 py-2">Дата</th>
                  <th className="px-3 py-2 text-right">Години</th>
                  <th className="px-3 py-2">Об'єкт</th>
                  <th className="px-3 py-2">Стан</th>
                </tr>
              </thead>
              <tbody>
                {plan.map(({ r, action }) => (
                  <tr key={r.key} className={cn('border-t border-line', (action === 'skip' || action === 'keep' || action === 'same') && 'text-faint')}>
                    <td className="px-3 py-2 whitespace-nowrap">{r.date ? formatDate(r.date) : r.raw.split(' ')[0]}</td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">{r.hours !== null ? formatHours(r.hours) : '—'}</td>
                    <td className="px-3 py-2">
                      {r.error ? (
                        <span className="text-xs">{r.object || '—'}</span>
                      ) : (
                        <select
                          aria-label={`Об'єкт для ${r.date}`}
                          value={r.picked}
                          onChange={(e) => setChoice((s) => ({ ...s, [r.key]: e.target.value }))}
                          className={cn(
                            'w-full rounded-md border bg-surface-2 px-2 py-1 text-sm text-fg',
                            r.picked ? 'border-line' : 'border-warning',
                          )}
                        >
                          {options}
                        </select>
                      )}
                      {r.object && !r.error && r.picked.startsWith('e:') && normName(r.object) !== normName(objName(r.picked.slice(2))) && (
                        <span className="mt-0.5 block text-[11px] text-faint">написано: {r.object}</span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {r.error ? (
                        <Badge tone="danger">{r.error}</Badge>
                      ) : r.sameAsExisting ? (
                        <Badge tone="neutral">вже записано</Badge>
                      ) : r.existing ? (
                        <label className="flex items-center gap-2 text-xs">
                          <input type="checkbox" checked={!!replace[r.key]} onChange={(e) => setReplace((s) => ({ ...s, [r.key]: e.target.checked }))} />
                          <span>
                            вже є {formatHours(r.existing.hours)} · {objName(r.existing.work_object_id)}: замінити
                          </span>
                        </label>
                      ) : !r.picked ? (
                        <Badge tone="warning">виберіть об'єкт</Badge>
                      ) : (
                        <label className="flex items-center gap-2 text-xs">
                          <input type="checkbox" checked={!skip[r.key]} onChange={(e) => setSkip((s) => ({ ...s, [r.key]: !e.target.checked }))} />
                          <span>{skip[r.key] ? 'пропустити' : 'додати'}</span>
                        </label>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Modal>
  )
}
