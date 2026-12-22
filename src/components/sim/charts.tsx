import type { Series } from '@/engine'
import type { MakerFill } from './derive'
import { cn } from '@/lib/cn'

const W = 720
const PAD = { l: 38, r: 10, t: 10, b: 20 }

export interface Overlay { label: string; mid?: number[]; equity?: number[]; inv?: number[] }

function stepPath(xs: number[], ys: Array<number | null>, x: (i: number) => number, y: (v: number) => number): string {
  let d = ''
  let open = false
  for (let i = 0; i < ys.length; i++) {
    const v = ys[i]
    if (v === null || v === undefined) { open = false; continue }
    d += `${open ? 'L' : 'M'}${x(xs[i]!).toFixed(1)} ${y(v).toFixed(1)}`
    open = true
  }
  return d
}

function sample<T>(arr: T[], max: number): { idx: number[]; vals: T[] } {
  const step = Math.max(1, Math.ceil(arr.length / max))
  const idx: number[] = []
  for (let i = 0; i < arr.length; i += step) idx.push(i)
  if (idx[idx.length - 1] !== arr.length - 1) idx.push(arr.length - 1)
  return { idx, vals: idx.map((i) => arr[i]!) }
}

/** Price chart: mid, optional true probability, the maker's quote band and its fills as shapes. A table of the same numbers sits behind a disclosure. */
export function PriceChart({ series, fills, cursorSec, showTrue, overlay, horizonSec }: { series: Series; fills: MakerFill[]; cursorSec: number; showTrue: boolean; overlay?: Overlay | null; horizonSec: number }) {
  const H = 240
  const n = series.mid.length
  const { idx } = sample(series.mid, 700)
  const mids = idx.map((i) => series.mid[i]!)
  const trues = idx.map((i) => series.p[i]! / 100)
  const bids = idx.map((i) => (series.bid[i]! > 0 ? series.bid[i]! : null))
  const asks = idx.map((i) => (series.ask[i]! > 0 ? series.ask[i]! : null))
  const oMids = overlay?.mid ? sample(overlay.mid, 700) : null
  const all = [...mids, ...(showTrue ? trues : []), ...bids.filter((v): v is number => v !== null), ...asks.filter((v): v is number => v !== null), ...(oMids?.vals ?? [])]
  const lo = Math.max(0, Math.floor(Math.min(...all) - 2))
  const hi = Math.min(100, Math.ceil(Math.max(...all) + 2))
  const x = (sec: number) => PAD.l + (sec / Math.max(1, n - 1)) * (W - PAD.l - PAD.r)
  const y = (v: number) => PAD.t + (1 - (v - lo) / Math.max(1, hi - lo)) * (H - PAD.t - PAD.b)
  const ticks = Array.from({ length: 5 }, (_, i) => Math.round(lo + ((hi - lo) * i) / 4))
  const cx = x(Math.min(cursorSec, n - 1))
  const shown = fills.filter((f) => f.t / 1000 <= cursorSec).slice(-300)
  const band = (() => {
    // Fill between the maker's bid and ask wherever both exist.
    let d = ''
    let start = -1
    const flush = (end: number) => {
      if (start < 0) return
      let top = ''
      let bot = ''
      for (let k = start; k <= end; k++) { top += `${k === start ? 'M' : 'L'}${x(idx[k]!).toFixed(1)} ${y(asks[k]!).toFixed(1)}`; }
      for (let k = end; k >= start; k--) bot += `L${x(idx[k]!).toFixed(1)} ${y(bids[k]!).toFixed(1)}`
      d += `${top}${bot}Z`
      start = -1
    }
    for (let k = 0; k < idx.length; k++) {
      if (bids[k] !== null && asks[k] !== null) { if (start < 0) start = k } else flush(k - 1)
    }
    flush(idx.length - 1)
    return d
  })()
  const rowsEvery = Math.max(1, Math.floor(n / 12))
  return (
    <figure className="rounded-lg border border-line bg-surface p-3">
      <figcaption className="mb-1 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <span className="font-medium text-ink">Price, in cents per share</span>
        <span className="flex flex-wrap gap-x-3 gap-y-1">
          <span><span className="mr-1 inline-block h-0.5 w-4 bg-ink align-middle" aria-hidden />Mid</span>
          {showTrue && <span><span className="mr-1 inline-block h-0 w-4 border-t-2 border-dashed border-accent align-middle" aria-hidden />True probability</span>}
          <span><span className="mr-1 inline-block h-2.5 w-4 rounded-sm bg-accent-soft align-middle" aria-hidden />Your quotes</span>
          <span><span aria-hidden className="mr-1 text-bid">▲</span>Bought</span>
          <span><span aria-hidden className="mr-1 text-ask">▼</span>Sold</span>
          {overlay && <span><span className="mr-1 inline-block h-0 w-4 border-t-2 border-dotted border-muted align-middle" aria-hidden />{overlay.label}</span>}
        </span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`Price chart over ${horizonSec} simulated seconds. Mid price ranges from ${Math.min(...mids)} to ${Math.max(...mids)} cents. A table with the same numbers follows.`}>
        {ticks.map((t) => (
          <g key={t}><line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeWidth="1" /><text x={PAD.l - 6} y={y(t) + 3} textAnchor="end" fontSize="10" fill="var(--muted)" className="num">{t}</text></g>
        ))}
        <text x={PAD.l} y={H - 5} fontSize="10" fill="var(--muted)" className="num">0s</text>
        <text x={W - PAD.r} y={H - 5} fontSize="10" fill="var(--muted)" textAnchor="end" className="num">{horizonSec}s</text>
        {band && <path d={band} fill="var(--accent-soft)" opacity="0.9" />}
        <path d={stepPath(idx, bids, x, y)} fill="none" stroke="var(--bid)" strokeWidth="1" opacity="0.8" className="chart-line" />
        <path d={stepPath(idx, asks, x, y)} fill="none" stroke="var(--ask)" strokeWidth="1" opacity="0.8" className="chart-line" />
        {oMids && <path d={stepPath(oMids.idx, oMids.vals, x, y)} fill="none" stroke="var(--muted)" strokeWidth="1.5" strokeDasharray="2 3" className="chart-line" />}
        {showTrue && <path d={stepPath(idx, trues, x, y)} fill="none" stroke="var(--accent)" strokeWidth="1.5" strokeDasharray="5 3" className="chart-line" />}
        <path d={stepPath(idx, mids, x, y)} fill="none" stroke="var(--ink)" strokeWidth="1.5" className="chart-line" />
        {shown.map((f) => {
          const px = x(f.t / 1000)
          const py = y(f.price)
          return f.side === 1
            ? <path key={f.idx} d={`M${px - 3.5} ${py + 3.5}L${px + 3.5} ${py + 3.5}L${px} ${py - 3.5}Z`} fill="var(--bid)" />
            : <path key={f.idx} d={`M${px - 3.5} ${py - 3.5}L${px + 3.5} ${py - 3.5}L${px} ${py + 3.5}Z`} fill="var(--ask)" />
        })}
        <line x1={cx} x2={cx} y1={PAD.t} y2={H - PAD.b} stroke="var(--ink)" strokeWidth="1" opacity="0.5" />
      </svg>
      <details className="mt-2 text-xs">
        <summary className="cursor-pointer text-muted">Show the numbers as a table</summary>
        <div className="mt-2 max-h-52 overflow-auto" tabIndex={0} role="region" aria-label="Price chart values">
          <table className="num w-full">
            <caption className="sr-only">Sampled values of the price chart</caption>
            <thead><tr>{['Second', 'Mid', 'True probability', 'Your bid', 'Your ask'].map((h) => <th key={h} scope="col" className="text-left font-medium text-muted">{h}</th>)}</tr></thead>
            <tbody>
              {Array.from({ length: Math.ceil(n / rowsEvery) }, (_, r) => r * rowsEvery).concat(n > 1 ? [n - 1] : []).map((i) => (
                <tr key={i} className="border-t border-line"><th scope="row" className="text-left font-normal">{i}</th><td>{series.mid[i]}</td><td>{(series.p[i]! / 100).toFixed(1)}</td><td>{series.bid[i] || 'none'}</td><td>{series.ask[i] || 'none'}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  )
}

/** Inventory in YES shares over time, with the cap marked. Negative means short YES. */
export function InventoryChart({ series, cursorSec, cap, overlay }: { series: Series; cursorSec: number; cap: number; overlay?: Overlay | null }) {
  const H = 130
  const n = series.inv.length
  const { idx, vals } = sample(series.inv, 700)
  const oInv = overlay?.inv ? sample(overlay.inv, 700) : null
  const m = Math.max(cap * 1.05, ...vals.map(Math.abs), ...(oInv?.vals.map(Math.abs) ?? [0]), 1)
  const x = (sec: number) => PAD.l + (sec / Math.max(1, n - 1)) * (W - PAD.l - PAD.r)
  const y = (v: number) => PAD.t + (1 - (v + m) / (2 * m)) * (H - PAD.t - PAD.b)
  const path = stepPath(idx, vals, x, y)
  const area = `${path}L${x(idx[idx.length - 1]!).toFixed(1)} ${y(0).toFixed(1)}L${x(0).toFixed(1)} ${y(0).toFixed(1)}Z`
  const cx = x(Math.min(cursorSec, n - 1))
  return (
    <figure className="rounded-lg border border-line bg-surface p-3">
      <figcaption className="mb-1 flex items-baseline justify-between gap-2 text-xs text-muted"><span className="font-medium text-ink">Inventory, YES shares</span><span>Dashed lines: the cap of ±{cap}</span></figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`Inventory over time, between ${Math.min(...vals)} and ${Math.max(...vals)} shares. The cap is ${cap}.`}>
        {[cap, 0, -cap].map((v) => (
          <g key={v}><line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} stroke={v === 0 ? 'var(--line-strong)' : 'var(--line-strong)'} strokeDasharray={v === 0 ? undefined : '4 3'} /><text x={PAD.l - 6} y={y(v) + 3} textAnchor="end" fontSize="10" fill="var(--muted)" className="num">{v}</text></g>
        ))}
        <path d={area} fill="var(--bid-soft)" opacity="0.8" />
        {oInv && <path d={stepPath(oInv.idx, oInv.vals, x, y)} fill="none" stroke="var(--muted)" strokeWidth="1.5" strokeDasharray="2 3" className="chart-line" />}
        <path d={path} fill="none" stroke="var(--bid)" strokeWidth="1.5" className="chart-line" />
        <line x1={cx} x2={cx} y1={PAD.t} y2={H - PAD.b} stroke="var(--ink)" strokeWidth="1" opacity="0.5" />
      </svg>
    </figure>
  )
}

/** Equity (cash plus inventory at mid) per run, for the compare view and the dashboard. Every line has a name and a dash style. */
const DASH = [undefined, '6 3', '2 3', '8 3 2 3', '1 4']
const COLORS = ['var(--accent)', 'var(--ask)', 'var(--bid)', 'var(--ink)', 'var(--err)']
export function OverlayChart({ title, lines, unit = '', xLabel = 'simulated seconds', zero = true }: { title: string; lines: Array<{ label: string; values: number[]; step?: number }>; unit?: string; xLabel?: string; zero?: boolean }) {
  const H = 220
  const all = lines.flatMap((l) => l.values)
  if (!all.length) return <p className="text-sm text-muted">Nothing to draw yet.</p>
  let lo = Math.min(...all, zero ? 0 : Infinity)
  let hi = Math.max(...all, zero ? 0 : -Infinity)
  if (lo === hi) { lo -= 1; hi += 1 }
  const span = Math.max(...lines.map((l) => (l.values.length - 1) * (l.step ?? 1)), 1)
  const x = (t: number) => PAD.l + 14 + (t / span) * (W - PAD.l - PAD.r - 14)
  const y = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b)
  const fmt = (v: number) => (Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(Math.round(v * 10) / 10))
  return (
    <figure className="rounded-lg border border-line bg-surface p-3">
      <figcaption className="mb-1 text-sm font-medium">{title}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`${title}: ${lines.map((l) => `${l.label} ends at ${fmt(l.values[l.values.length - 1]!)}${unit}`).join(', ')}`}>
        {[lo, (lo + hi) / 2, hi].map((t) => <g key={t}><line x1={PAD.l + 14} x2={W - PAD.r} y1={y(t)} y2={y(t)} stroke="var(--line)" /><text x={PAD.l + 8} y={y(t) + 3} textAnchor="end" fontSize="10" fill="var(--muted)" className="num">{fmt(t)}</text></g>)}
        {zero && lo < 0 && hi > 0 && <line x1={PAD.l + 14} x2={W - PAD.r} y1={y(0)} y2={y(0)} stroke="var(--line-strong)" />}
        {lines.map((l, k) => (
          <path key={l.label} d={l.values.map((v, i) => `${i ? 'L' : 'M'}${x(i * (l.step ?? 1)).toFixed(1)} ${y(v).toFixed(1)}`).join('')} fill="none" stroke={COLORS[k % COLORS.length]} strokeWidth="1.75" strokeDasharray={DASH[k % DASH.length]} className="chart-line" />
        ))}
        <text x={W - PAD.r} y={H - 4} textAnchor="end" fontSize="10" fill="var(--muted)">{xLabel}</text>
      </svg>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2">
        {lines.map((l, k) => (
          <li key={l.label} className="flex items-center gap-1.5">
            <svg width="22" height="6" aria-hidden><line x1="0" x2="22" y1="3" y2="3" stroke={COLORS[k % COLORS.length]} strokeWidth="2" strokeDasharray={DASH[k % DASH.length]} /></svg>
            <span>{l.label}</span><span className="num text-muted">ends {fmt(l.values[l.values.length - 1]!)}{unit}</span>
          </li>
        ))}
      </ul>
    </figure>
  )
}

/** Distribution of final P&L over many seeds. Bars carry their counts as text in the table below. */
export function Histogram({ bins, unit = '$' }: { bins: Array<{ from: number; to: number; count: number }>; unit?: string }) {
  const H = 150
  const max = Math.max(1, ...bins.map((b) => b.count))
  const bw = (W - PAD.l - PAD.r) / bins.length
  const zeroAt = bins.findIndex((b) => b.from <= 0 && b.to >= 0)
  const lbl = (c: number) => `${unit}${(c / 100).toFixed(0)}`
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H + 18}`} className="h-auto w-full" role="img" aria-label={`Histogram of final profit and loss across seeds, from ${lbl(bins[0]!.from)} to ${lbl(bins[bins.length - 1]!.to)}. A table follows.`}>
        {bins.map((b, i) => {
          const h = (b.count / max) * (H - 14)
          return <rect key={i} x={PAD.l + i * bw + 1} y={H - h} width={bw - 2} height={h} fill={b.to <= 0 ? 'var(--err)' : b.from >= 0 ? 'var(--ok)' : 'var(--muted)'} opacity="0.85" />
        })}
        <line x1={PAD.l} x2={W - PAD.r} y1={H} y2={H} stroke="var(--line-strong)" />
        {zeroAt >= 0 && <line x1={PAD.l + (zeroAt + (0 - bins[zeroAt]!.from) / Math.max(1e-9, bins[zeroAt]!.to - bins[zeroAt]!.from)) * bw} x2={PAD.l + (zeroAt + (0 - bins[zeroAt]!.from) / Math.max(1e-9, bins[zeroAt]!.to - bins[zeroAt]!.from)) * bw} y1={0} y2={H} stroke="var(--ink)" strokeDasharray="3 3" />}
        <text x={PAD.l} y={H + 13} fontSize="10" fill="var(--muted)" className="num">{lbl(bins[0]!.from)}</text>
        <text x={W - PAD.r} y={H + 13} fontSize="10" fill="var(--muted)" textAnchor="end" className="num">{lbl(bins[bins.length - 1]!.to)}</text>
      </svg>
      <details className="text-xs"><summary className="cursor-pointer text-muted">Show the counts</summary>
        <table className="num mt-2 w-full"><caption className="sr-only">Seeds per profit and loss range</caption><thead><tr><th scope="col" className="text-left font-medium text-muted">From</th><th scope="col" className="text-left font-medium text-muted">To</th><th scope="col" className="text-right font-medium text-muted">Seeds</th></tr></thead>
          <tbody>{bins.map((b, i) => <tr key={i} className="border-t border-line"><td>{lbl(b.from)}</td><td>{lbl(b.to)}</td><td className="text-right">{b.count}</td></tr>)}</tbody></table>
      </details>
    </figure>
  )
}

/** Sweep results. Wide screens get a heatmap; phones get a ranked list. Colour is never the only carrier: every cell prints its value. */
export function Heatmap({ axes, cells }: { axes: Array<{ key: string; values: number[] }>; cells: Array<{ x: number; y: number; mean: number; p5: number; p95: number; fills: number; params: Record<string, number> }> }) {
  const max = Math.max(1, ...cells.map((c) => Math.abs(c.mean)))
  const ax = axes[0]!
  const ay = axes[1]
  const cell = (x: number, y: number) => cells.find((c) => c.x === x && c.y === y)
  const tone = (v: number) => {
    const a = Math.min(1, Math.abs(v) / max)
    return v >= 0 ? `color-mix(in srgb, var(--ok) ${Math.round(a * 55)}%, var(--surface))` : `color-mix(in srgb, var(--err) ${Math.round(a * 55)}%, var(--surface))`
  }
  const ranked = [...cells].sort((a, b) => b.mean - a.mean)
  const name = (c: (typeof cells)[number]) => Object.entries(c.params).map(([k, v]) => `${k} ${v}`).join(', ')
  return (
    <div>
      <div className="hidden overflow-x-auto md:block" tabIndex={0} role="region" aria-label="Sweep heatmap">
        <table className="num w-full border-separate border-spacing-1 text-xs">
          <caption className="sr-only">Mean final profit and loss in dollars for each parameter pair</caption>
          <thead><tr><th scope="col" className="text-left font-medium text-muted">{ay ? `${ay.key} \\ ${ax.key}` : ax.key}</th>{ax.values.map((v) => <th key={v} scope="col" className="font-medium text-muted">{v}</th>)}</tr></thead>
          <tbody>
            {(ay ? ay.values : [0]).map((yv, yi) => (
              <tr key={yi}>
                <th scope="row" className="text-left font-medium text-muted">{ay ? yv : 'mean'}</th>
                {ax.values.map((_, xi) => { const c = cell(xi, yi); return <td key={xi} className="rounded px-2 py-2 text-center" style={{ background: c ? tone(c.mean) : undefined }}>{c ? (c.mean / 100).toFixed(2) : ''}</td> })}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-muted">Mean final P&L in dollars. Green is a profit, red a loss; each cell also prints its number.</p>
      </div>
      <ol className="space-y-1.5 md:hidden" aria-label="Cells ranked by mean profit">
        {ranked.map((c, i) => (
          <li key={i} className="flex items-baseline justify-between gap-3 rounded border border-line px-3 py-2 text-sm"><span className="min-w-0 truncate text-ink-2">{i + 1}. {name(c)}</span><span className={cn('num shrink-0 font-medium', c.mean >= 0 ? 'text-ok' : 'text-err')}>{c.mean >= 0 ? '+' : '-'}${Math.abs(c.mean / 100).toFixed(2)}</span></li>
        ))}
      </ol>
    </div>
  )
}
