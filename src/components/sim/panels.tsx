'use client'
import { useEffect, useMemo, useRef } from 'react'
import { AGENT, COLS, KIND, replayBook } from '@/engine'
import type { RunResult, Summary } from '@/engine'
import { cn } from '@/lib/cn'
import { countAt, logRow, makerFills, mmss, price } from './derive'

const usd = (cents: number, signed = true) => `${signed && cents > 0 ? '+' : cents < 0 ? '-' : ''}$${Math.abs(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/** Order book ladder at the cursor: asks above, bids below, the maker's own size marked with a diamond. Phones see five levels, desktops eight. */
export function Ladder({ events, k, levels = 8 }: { events: number[]; k: number; levels?: number }) {
  const book = useMemo(() => replayBook(events, k), [events, k])
  const { bids, asks } = book.ladder(levels)
  const max = Math.max(1, ...bids.map((b) => b[1]), ...asks.map((a) => a[1]))
  const lastTrade = useMemo(() => {
    for (let i = Math.min(k, events.length / COLS) - 1; i >= 0; i--) if (events[i * COLS + 1] === KIND.trade) return events[i * COLS + 3]!
    return null
  }, [events, k])
  const row = (side: 1 | -1, p: number, size: number, depth: number) => {
    const mine = book.ownerSizeAt(side, p, AGENT.maker)
    return (
      <tr key={`${side}${p}`} className={cn('relative', depth >= 5 && 'max-sm:hidden')}>
        <td className="relative px-2 py-1 text-left">
          <span className={cn('absolute inset-y-0 left-0 opacity-30', side === 1 ? 'bg-bid' : 'bg-ask')} style={{ width: `${(size / max) * 100}%` }} aria-hidden />
          <span className="relative">{size}</span>
        </td>
        <td className={cn('px-2 py-1 text-right font-medium', side === 1 ? 'text-bid' : 'text-ask')}>{side === 1 ? 'Bid' : 'Ask'} {price(p)}</td>
        <td className="w-14 px-2 py-1 text-right text-xs">{mine > 0 ? <span title={`Your size here: ${mine}`}><span aria-hidden>◆ </span>you {mine}</span> : ''}</td>
      </tr>
    )
  }
  const bestBid = bids[0]?.[0]
  const bestAsk = asks[0]?.[0]
  return (
    <section className="rounded-lg border border-line bg-surface" aria-label="Order book ladder">
      <h2 className="border-b border-line px-3 py-2 text-sm font-semibold">Order book</h2>
      <table className="num w-full text-sm">
        <caption className="sr-only">Resting orders at the playhead: size and price per level. A diamond marks your own size.</caption>
        <thead><tr className="text-xs text-muted"><th scope="col" className="px-2 py-1 text-left font-medium">Size</th><th scope="col" className="px-2 py-1 text-right font-medium">Side and price</th><th scope="col" className="px-2 py-1 text-right font-medium">Yours</th></tr></thead>
        <tbody>
          {asks.map(([p, s], i) => ({ p, s, i })).reverse().map((a) => row(-1, a.p, a.s, a.i))}
          <tr className="border-y border-line bg-surface-2 text-xs"><td className="px-2 py-1.5 text-muted" colSpan={3}>{bestBid && bestAsk ? <>Spread <b className="text-ink">{bestAsk - bestBid}</b> tick{bestAsk - bestBid === 1 ? '' : 's'}{lastTrade !== null ? <> · last trade <b className="text-ink">{price(lastTrade)}</b></> : null}</> : 'One side of the book is empty'}</td></tr>
          {bids.map(([p, s], i) => row(1, p, s, i))}
        </tbody>
      </table>
    </section>
  )
}

export interface Live { cash: number; inv: number; equity: number; realised: number; unrealised: number; pnl: number; fills: number; drawdown: number; mid: number; trueP: number }

export function liveAt(result: RunResult, k: number): Live {
  const s = result.series
  const n = result.events.length / COLS
  const ms = k <= 0 ? 0 : result.events[(Math.min(k, n) - 1) * COLS]!
  const i = k >= n ? s.equity.length - 1 : Math.min(s.equity.length - 1, Math.floor(ms / 1000))
  let peak = result.summary.startCash
  for (let j = 0; j <= i; j++) peak = Math.max(peak, s.equity[j]!)
  const fills = makerFills(result.events).filter((f) => f.idx < k).length
  return { cash: s.cash[i]!, inv: s.inv[i]!, equity: s.equity[i]!, realised: s.realised[i]!, unrealised: s.unrealised[i]!, pnl: s.equity[i]! - result.summary.startCash, fills, drawdown: peak - s.equity[i]!, mid: s.mid[i]!, trueP: s.p[i]! / 100 }
}

const Stat = ({ label, value, tone, note }: { label: string; value: string; tone?: 'ok' | 'err'; note?: string }) => (
  <div className="rounded-md border border-line px-3 py-2">
    <dt className="text-xs text-muted">{label}</dt>
    <dd className={cn('num text-base font-semibold', tone === 'ok' && 'text-ok', tone === 'err' && 'text-err')}>{value}</dd>
    {note && <dd className="text-[11px] leading-tight text-muted">{note}</dd>}
  </div>
)

export function MetricsPanel({ result, k, atEnd }: { result: RunResult; k: number; atEnd: boolean }) {
  const live = liveAt(result, k)
  const s: Summary = result.summary
  return (
    <section className="space-y-3 rounded-lg border border-line bg-surface p-3" aria-label="Metrics">
      <h2 className="text-sm font-semibold">{atEnd ? 'Final result' : 'At the playhead'}</h2>
      <dl className="grid grid-cols-2 gap-2">
        <Stat label="Profit and loss" value={usd(atEnd ? s.pnl.total : live.pnl)} tone={(atEnd ? s.pnl.total : live.pnl) >= 0 ? 'ok' : 'err'} note={atEnd ? 'after settlement' : 'marked at the mid'} />
        <Stat label="Cash" value={usd(live.cash, false)} />
        <Stat label="Inventory" value={`${live.inv} YES`} note={live.inv < 0 ? 'short YES' : live.inv > 0 ? 'long YES' : 'flat'} />
        <Stat label="Fills" value={String(atEnd ? s.fills.count : live.fills)} />
        <Stat label="Realised" value={usd(atEnd ? s.pnl.realised : live.realised)} tone={(atEnd ? s.pnl.realised : live.realised) >= 0 ? 'ok' : 'err'} />
        <Stat label="Unrealised" value={usd(atEnd ? 0 : live.unrealised)} tone={(atEnd ? 0 : live.unrealised) >= 0 ? 'ok' : 'err'} note={atEnd ? 'all settled' : undefined} />
        <Stat label="Drawdown" value={usd(atEnd ? -s.maxDrawdown : -live.drawdown, false)} note={atEnd ? 'worst peak to trough' : 'from the peak so far'} />
        <Stat label="True probability" value={`${(live.trueP).toFixed(1)}%`} note={`Mid ${live.mid}`} />
      </dl>
      {atEnd && (
        <div>
          <p className="mb-1 text-xs font-medium text-muted">Where the profit came from</p>
          <table className="num w-full text-sm">
            <caption className="sr-only">Profit and loss decomposition</caption>
            <tbody>
              {([['Spread captured', s.pnl.spreadCapture], ['Inventory marked to mid', s.pnl.inventory], ['Settlement at 1 or 0', s.pnl.settlement], ['Fee rebates', s.pnl.fees]] as const).map(([l, v]) => (
                <tr key={l} className="border-t border-line"><th scope="row" className="py-1 text-left font-normal text-ink-2">{l}</th><td className={cn('py-1 text-right', v >= 0 ? 'text-ok' : 'text-err')}>{usd(v)}</td></tr>
              ))}
              <tr className="border-t-2 border-line-strong font-semibold"><th scope="row" className="py-1 text-left">Total</th><td className="py-1 text-right">{usd(s.pnl.total)}</td></tr>
            </tbody>
          </table>
          <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
            {([
              ['Outcome', s.outcome === 1 ? 'YES (pays 1)' : 'NO (pays 0)'], ['Final probability', `${(s.finalProbability * 100).toFixed(1)}%`],
              ['Bought / sold', `${s.fills.buyVolume} / ${s.fills.sellVolume}`], ['Largest inventory', `${s.inventory.max} shares`],
              ['Adverse selection, 10 s', `${s.adverse.ticks10s.toFixed(2)} ticks`], ['Adverse selection, 60 s', `${s.adverse.ticks60s.toFixed(2)} ticks`],
              ['Sharpe-like (not annualised)', s.sharpeLike.toFixed(3)], ['Quoting uptime', `${s.quoteUptimePct.toFixed(0)}%`],
              ['Largest exposure', usd(s.exposureMax, false)], ['Rejected orders', String(s.rejects)],
            ] as const).map(([l, v]) => <div key={l} className="flex justify-between gap-2 border-t border-line pt-1"><dt className="text-muted">{l}</dt><dd className="num text-right">{v}</dd></div>)}
          </dl>
          {s.halted && <p role="status" className="mt-2 rounded border border-warn/40 bg-warn-soft px-2 py-1 text-xs text-warn">Kill switch fired at {mmss(s.halted.atMs)} ({s.halted.reason === 'loss' ? 'total loss limit' : 'drawdown limit'}). Quoting stopped for the rest of the run.</p>}
        </div>
      )}
    </section>
  )
}

/** A window of the event log around the playhead. The table is the accessible equivalent of the chart markers. */
export function EventLog({ events, k, rows = 12 }: { events: number[]; k: number; rows?: number }) {
  const n = events.length / COLS
  const end = Math.min(Math.max(k, rows), n)
  const start = Math.max(0, end - rows)
  const ref = useRef<HTMLTableRowElement>(null)
  useEffect(() => { void ref.current }, [k])
  const items = Array.from({ length: end - start }, (_, i) => logRow(events, start + i))
  return (
    <section className="rounded-lg border border-line bg-surface" aria-label="Event log">
      <h2 className="flex items-baseline justify-between border-b border-line px-3 py-2 text-sm font-semibold">Event log<span className="num text-xs font-normal text-muted">{k} of {n}</span></h2>
      <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Event log table">
        <table className="num w-full text-xs">
          <caption className="sr-only">Events up to the playhead, newest last</caption>
          <thead><tr className="text-left text-muted">{['Time', 'Event', 'Who', 'Side', 'Price', 'Size', 'What happened'].map((h) => <th key={h} scope="col" className="px-2 py-1.5 font-medium">{h}</th>)}</tr></thead>
          <tbody>
            {items.length === 0 && <tr><td colSpan={7} className="px-2 py-4 text-center text-muted">Nothing has happened yet. Press play or step forward.</td></tr>}
            {items.map((r) => (
              <tr key={r.idx} ref={r.idx === k - 1 ? ref : undefined} className={cn('border-t border-line', r.idx === k - 1 && 'bg-accent-soft')} aria-current={r.idx === k - 1 ? 'true' : undefined}>
                <td className="px-2 py-1 whitespace-nowrap">{r.time}</td><td className="px-2 py-1">{r.kind}</td><td className="px-2 py-1">{r.agent}</td>
                <td className={cn('px-2 py-1', r.side === 'bid' && 'text-bid', r.side === 'ask' && 'text-ask')}>{r.side === 'bid' ? '▲ bid' : r.side === 'ask' ? '▼ ask' : ''}</td>
                <td className="px-2 py-1">{r.price}</td><td className="px-2 py-1">{r.size}</td><td className="px-2 py-1 font-sans text-ink-2">{r.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

/** The scrubber: a density strip of events over time with the maker's fills marked, and a slider over event numbers. */
export function Timeline({ result, k, onSeek }: { result: RunResult; k: number; onSeek: (k: number) => void }) {
  const n = result.events.length / COLS
  const buckets = 90
  const dens = useMemo(() => {
    const d = new Array<number>(buckets).fill(0)
    for (let i = 0; i < n; i++) d[Math.min(buckets - 1, Math.floor((result.events[i * COLS]! / result.horizonMs) * buckets))]!++
    return d
  }, [result, n])
  const fills = useMemo(() => makerFills(result.events), [result])
  const dmax = Math.max(1, ...dens)
  const pos = n ? (k / n) * 100 : 0
  return (
    <div className="rounded-lg border border-line bg-surface px-3 pb-2 pt-2">
      <div className="relative h-8" aria-hidden>
        <svg viewBox={`0 0 ${buckets} 32`} preserveAspectRatio="none" className="h-8 w-full">
          {dens.map((v, i) => <rect key={i} x={i + 0.1} width={0.8} y={32 - (v / dmax) * 28} height={(v / dmax) * 28} fill="var(--line-strong)" />)}
          {fills.filter((_, i) => i % Math.max(1, Math.ceil(fills.length / 120)) === 0).map((f) => <rect key={f.idx} x={(f.t / result.horizonMs) * buckets} width={0.35} y={0} height={5} fill={f.side === 1 ? 'var(--bid)' : 'var(--ask)'} />)}
        </svg>
        <span className="absolute inset-y-0 w-px bg-ink/60" style={{ left: `${pos}%` }} />
      </div>
      <label className="sr-only" htmlFor="scrub">Scrub through the run by event number</label>
      <input id="scrub" type="range" min={0} max={n} value={k} onChange={(e) => onSeek(Number(e.target.value))} className="w-full" aria-valuetext={`event ${k} of ${n}, at ${mmss(k > 0 ? result.events[(k - 1) * COLS]! : 0)} simulated time`} />
      <div className="num flex justify-between text-xs text-muted"><span>{mmss(k > 0 ? result.events[(Math.min(k, n) - 1) * COLS]! : 0)}</span><span>event {k} / {n}</span><span>{mmss(result.horizonMs)}</span></div>
    </div>
  )
}

export { countAt }
