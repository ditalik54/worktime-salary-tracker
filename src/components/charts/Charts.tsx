import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatCents, formatHoursH } from '../../lib/format'

const axis = { fontSize: 11, fill: 'var(--muted)' }

interface Row {
  label: string
  [k: string]: string | number
}

interface TipProps {
  active?: boolean
  payload?: ReadonlyArray<{ dataKey?: unknown; name?: unknown; value?: unknown; color?: string }>
  label?: unknown
  kind: 'hours' | 'money'
  currency: string
}

function ChartTooltip({ active, payload, label, kind, currency }: TipProps) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-xl border border-line-strong bg-surface-2 px-3 py-2 text-xs shadow-pop">
      <p className="mb-1 font-medium text-fg">{String(label ?? '')}</p>
      {payload.map((p) => (
        <div key={String(p.dataKey)} className="flex items-center gap-2 text-muted">
          <span className="size-2 rounded-sm" style={{ background: p.color }} />
          <span>{String(p.name ?? '')}</span>
          <span className="tabular ml-auto pl-3 font-medium text-fg">
            {kind === 'hours' ? formatHoursH(Math.round(Number(p.value) * 100)) : formatCents(Math.round(Number(p.value) * 100), currency)}
          </span>
        </div>
      ))}
    </div>
  )
}

const compactMoney = (v: number) => (Math.abs(v) >= 1000 ? `${(v / 1000).toLocaleString('uk-UA', { maximumFractionDigits: 1 })}k` : String(v))

/** Single series bar chart (hours per month/period). Values are plain numbers (hours). */
export function HoursChart({ data, height = 240 }: { data: Row[]; height?: number }) {
  return (
    <div style={{ height }} className="w-full min-w-0" role="img" aria-label="Графік годин за місяцями">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 4, left: -18, bottom: 0 }} barCategoryGap="28%">
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={8} />
          <YAxis tick={axis} tickLine={false} axisLine={false} width={44} allowDecimals={false} />
          <Tooltip cursor={{ fill: 'var(--line)' }} content={(p) => <ChartTooltip active={p.active} payload={p.payload} label={p.label} kind="hours" currency="PLN" />} />
          <Bar dataKey="hours" name="Години" fill="var(--series-1)" radius={[4, 4, 0, 0]} maxBarSize={36} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

/** Gross vs net per month/period. Values are plain numbers (currency units). */
export function EarningsChart({ data, currency, height = 240 }: { data: Row[]; currency: string; height?: number }) {
  return (
    <div style={{ height }} className="w-full min-w-0" role="img" aria-label="Графік заробітку: брутто і нетто">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 4, left: -10, bottom: 0 }} barCategoryGap="24%" barGap={2}>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={8} />
          <YAxis tick={axis} tickLine={false} axisLine={false} width={48} tickFormatter={compactMoney} />
          <Tooltip cursor={{ fill: 'var(--line)' }} content={(p) => <ChartTooltip active={p.active} payload={p.payload} label={p.label} kind="money" currency={currency} />} />
          <Legend
            verticalAlign="top"
            align="right"
            height={28}
            iconType="square"
            iconSize={8}
            formatter={(v) => <span className="text-xs text-muted">{v}</span>}
          />
          <Bar dataKey="gross" name="Брутто" fill="var(--series-1)" radius={[4, 4, 0, 0]} maxBarSize={22} />
          <Bar dataKey="net" name="Нетто" fill="var(--series-2)" radius={[4, 4, 0, 0]} maxBarSize={22} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

/** Horizontal bars as plain HTML: readable labels at any width, works on mobile. */
export function DistributionBars({ rows, valueLabel }: { rows: Array<{ key: string; name: string; value: number; display: string; sub?: string; muted?: boolean }>; valueLabel?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  const total = rows.reduce((a, r) => a + r.value, 0) || 1
  return (
    <ul className="grid gap-3" aria-label={valueLabel}>
      {rows.map((r) => (
        <li key={r.key} className="group" title={`${r.name}: ${r.display}`}>
          <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[13px]">
            <span className={`truncate font-medium ${r.muted ? 'text-muted' : ''}`}>{r.name}</span>
            <span className="tabular shrink-0 text-muted">
              <span className="font-medium text-fg">{r.display}</span>
              <span className="ml-2 text-faint">{Math.round((r.value / total) * 100)}%</span>
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-surface-2">
            <div
              className="h-full rounded-full transition-[width] duration-500 group-hover:brightness-110"
              style={{ width: `${(r.value / max) * 100}%`, background: r.muted ? 'var(--faint)' : 'var(--series-1)' }}
            />
          </div>
          {r.sub && <p className="mt-1 text-[11px] text-faint">{r.sub}</p>}
        </li>
      ))}
    </ul>
  )
}
