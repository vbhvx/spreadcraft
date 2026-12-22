'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { COLS, SCENARIO_PRESETS, STRATEGY_PRESETS, runSimulation, scenarioSchema } from '@/engine'
import { Button } from '@/components/ui/button'
import { InventoryChart, PriceChart } from '@/components/sim/charts'
import { makerFills, mmss } from '@/components/sim/derive'
import { Ladder, liveAt } from '@/components/sim/panels'
import { usd, plusMinusTone } from '@/lib/format'

/** The landing page's live run: the real engine, a ten-minute market, seed 42, playing in your browser. No data comes from a server. */
export function HeroSim() {
  const result = useMemo(() => runSimulation({ scenario: scenarioSchema.parse({ ...SCENARIO_PRESETS.baseline, horizonSec: 600 }), strategy: STRATEGY_PRESETS.baseline!, seed: 42 }), [])
  const n = result.events.length / COLS
  const fills = useMemo(() => makerFills(result.events), [result])
  const [k, setK] = useState(0)
  const [playing, setPlaying] = useState(false)
  const kRef = useRef(0)
  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduce) { kRef.current = n; setK(n) } else setPlaying(true)
  }, [n])
  useEffect(() => {
    if (!playing) return
    let raf = 0
    let last = performance.now()
    const step = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      kRef.current = Math.min(n, kRef.current + dt * 700)
      setK(Math.floor(kRef.current))
      if (kRef.current >= n) { setPlaying(false); return }
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [playing, n])
  const live = liveAt(result, k)
  const sec = k >= n ? result.series.mid.length - 1 : Math.floor((k > 0 ? result.events[(k - 1) * COLS]! : 0) / 1000)
  const done = k >= n
  return (
    <div className="rounded-xl border border-line-strong bg-surface p-3 shadow-sm" role="region" aria-label="Live simulation: a market maker against informed traders">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
        <p className="text-sm font-medium">Live run <span className="num ml-1 text-xs font-normal text-muted">seed 42, {mmss(k > 0 ? result.events[(Math.min(k, n) - 1) * COLS]! : 0)} of 10:00</span></p>
        <div className="flex items-center gap-2">
          <p className={`num text-lg font-semibold ${plusMinusTone(done ? result.summary.pnl.total : live.pnl)}`} aria-label="Profit and loss so far">{usd(done ? result.summary.pnl.total : live.pnl, true)}</p>
          <Button type="button" variant="secondary" className="h-9 px-3" aria-pressed={playing} onClick={() => { if (done) { kRef.current = 0; setK(0); setPlaying(true) } else setPlaying((x) => !x) }}>{playing ? 'Pause' : done ? 'Replay' : 'Play'}</Button>
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_240px]">
        <div className="space-y-3">
          <PriceChart series={result.series} fills={fills} cursorSec={sec} showTrue horizonSec={result.horizonMs / 1000} />
          <div className="hidden md:block"><InventoryChart series={result.series} cursorSec={sec} cap={STRATEGY_PRESETS.baseline!.maxInventory} /></div>
        </div>
        <div className="hidden md:block"><Ladder events={result.events} k={k} levels={6} /></div>
      </div>
      <p className="mt-2 px-1 text-xs text-muted">Inventory <b className="num text-ink">{live.inv}</b> YES · fills <b className="num text-ink">{live.fills}</b> · cash <b className="num text-ink">{usd(live.cash)}</b>. Simulated; not advice.</p>
    </div>
  )
}
