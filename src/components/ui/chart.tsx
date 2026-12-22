import { cn } from '@/lib/cn'

export interface Series { label: string; values: number[]; tone?: 'accent' | 'ok' | 'err' | 'warn' }
const STROKE = { accent: 'var(--accent)', ok: 'var(--ok)', err: 'var(--err)', warn: 'var(--warn)' }

/** Small server-rendered line chart. Every chart has a data table behind a disclosure, so nothing depends on seeing the line. */
export function LineChart({ title, labels, series, unit = '', className, height = 120 }: { title: string; labels: string[]; series: Series[]; unit?: string; className?: string; height?: number }) {
  const n = Math.max(...series.map((s) => s.values.length), 0)
  const W = 600
  const H = height
  const max = Math.max(1e-9, ...series.flatMap((s) => s.values))
  const x = (i: number) => (n <= 1 ? W / 2 : (i / (n - 1)) * (W - 8) + 4)
  const y = (v: number) => H - 6 - (v / max) * (H - 14)
  return (
    <figure className={cn('rounded-lg border border-line bg-surface p-4', className)}>
      <figcaption className="mb-2 flex items-baseline justify-between gap-3 text-sm">
        <span className="font-medium">{title}</span>
        <span className="num text-xs text-muted">peak {Number(max.toFixed(max < 10 ? 2 : 0)).toLocaleString('en-US')}{unit}</span>
      </figcaption>
      {n === 0 ? <p className="py-8 text-center text-sm text-muted">No data in this window yet.</p> : (
        <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`${title}: ${series.map((s) => `${s.label} peaks at ${Math.max(...s.values, 0)}${unit}`).join(', ')}`} preserveAspectRatio="none">
          <line x1="0" x2={W} y1={H - 6} y2={H - 6} stroke="var(--line-strong)" strokeWidth="1" />
          {series.map((s) => (
            <polyline key={s.label} fill="none" stroke={STROKE[s.tone ?? 'accent']} strokeWidth="1.75" strokeLinejoin="round" vectorEffect="non-scaling-stroke" points={s.values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')} />
          ))}
        </svg>
      )}
      <div className="mt-2 flex flex-wrap gap-x-4 text-xs text-muted">{series.map((s) => <span key={s.label}><span className="mr-1 inline-block size-2 rounded-full align-middle" style={{ background: STROKE[s.tone ?? 'accent'] }} aria-hidden />{s.label}</span>)}</div>
      {n > 0 && (
        <details className="mt-2 text-xs">
          <summary className="cursor-pointer text-muted">Show the numbers</summary>
          <div className="mt-2 max-h-48 overflow-auto" tabIndex={0} role="region" aria-label="Chart values">
            <table className="num w-full">
              <thead><tr><th scope="col" className="text-left font-medium text-muted">Time</th>{series.map((s) => <th key={s.label} scope="col" className="text-right font-medium text-muted">{s.label}</th>)}</tr></thead>
              <tbody>{Array.from({ length: n }, (_, i) => <tr key={i} className="border-t border-line"><th scope="row" className="text-left font-normal">{labels[i] ?? i}</th>{series.map((s) => <td key={s.label} className="text-right">{s.values[i] ?? ''}</td>)}</tr>)}</tbody>
            </table>
          </div>
        </details>
      )}
    </figure>
  )
}
