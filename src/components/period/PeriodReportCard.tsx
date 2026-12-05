import { useMemo, useState } from 'react'
import { Copy, RotateCcw } from 'lucide-react'
import { useData } from '../../context/DataContext'
import { useToast } from '../../context/ToastContext'
import { Card, CardHeader } from '../ui/Card'
import { Button } from '../ui/Button'
import { Select, Textarea } from '../ui/Field'
import { Badge } from '../ui/Badge'
import { formatPeriod } from '../../lib/format'
import { generatePeriodReport, periodReport } from '../../lib/periodReport'

/** Official per-location report of a pay period: generated, editable, copyable, kept for every period. */
export function PeriodReportCard({ defaultPeriodId }: { defaultPeriodId?: string }) {
  const { periods, entries, objects, saveReport } = useData()
  const toast = useToast()
  const sorted = useMemo(() => [...periods].sort((a, b) => (a.period_start < b.period_start ? 1 : -1)), [periods])
  const [selected, setSelected] = useState<string | undefined>(defaultPeriodId)
  const period = sorted.find((p) => p.id === selected) ?? sorted.find((p) => p.id === defaultPeriodId) ?? sorted[0]
  const report = period ? periodReport(period, entries, objects) : null
  const [draft, setDraft] = useState<string | null>(null)
  const [draftFor, setDraftFor] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  if (period && draftFor !== period.id + (report?.text ?? '')) {
    setDraftFor(period.id + (report?.text ?? ''))
    setDraft(null)
  }
  if (!period || !report) return null
  const text = draft ?? report.text
  const dirty = draft !== null && draft !== report.text

  const run = async (fn: () => Promise<void>, ok: string) => {
    setSaving(true)
    try {
      await fn()
      toast.success(ok)
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      toast.success('Звіт скопійовано')
    } catch {
      toast.error('Не вдалося скопіювати: виділіть текст і скопіюйте вручну')
    }
  }

  return (
    <Card>
      <CardHeader
        title="Звіт за період"
        subtitle="Години по кожному об'єкту окремо, без загальної суми і без чорних годин"
        action={report.edited ? <Badge tone="neutral">Змінено вручну</Badge> : <Badge tone="accent">Автоматично</Badge>}
      />
      <div className="grid gap-4 p-5">
        <Select label="Період" value={period.id} onChange={(e) => setSelected(e.target.value)}>
          {sorted.map((p) => (
            <option key={p.id} value={p.id}>
              {formatPeriod(p.period_start, p.period_end)}
            </option>
          ))}
        </Select>
        <Textarea label="Текст звіту" value={text} onChange={(e) => setDraft(e.target.value)} rows={Math.min(12, text.split('\n').length + 2)} className="font-mono text-[13px]" maxLength={5000} />
        <div className="flex flex-wrap gap-2">
          <Button icon={<Copy className="size-4" />} onClick={copy}>
            Копіювати
          </Button>
          <Button variant="secondary" loading={saving} disabled={!dirty} onClick={() => run(() => saveReport(period.id, draft!.trim() ? draft! : null), 'Звіт збережено')}>
            Зберегти зміни
          </Button>
          {report.edited && (
            <Button
              variant="ghost"
              icon={<RotateCcw className="size-4" />}
              disabled={saving}
              onClick={() => run(() => saveReport(period.id, null), 'Повернуто автоматичний звіт')}
              title={generatePeriodReport(period, entries, objects)}
            >
              Повернути автоматичний
            </Button>
          )}
        </div>
      </div>
    </Card>
  )
}
