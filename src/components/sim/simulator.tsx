'use client'
import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { COLS, SWEEP_KEYS, distribution, eventsCsv, runSimulation, runSweep, scenarioSchema, strategySchema } from '@/engine'
import type { Distribution, RunResult, Scenario, Strategy, SweepCell } from '@/engine'
import { cn } from '@/lib/cn'
import { Button } from '@/components/ui/button'
import { Heatmap, Histogram, InventoryChart, OverlayChart, PriceChart } from './charts'
import type { Overlay } from './charts'
import { makerFills } from './derive'
import { ScenarioForm, StrategyForm } from './forms'
import { EventLog, Ladder, MetricsPanel, Timeline, liveAt } from './panels'
import type { Res, SavedScenario, SavedStrategy, SimActions, SimInputs } from './types'

export interface SimulatorProps {
  mode: 'workspace' | 'public'
  slug?: string
  canWrite?: boolean
  verified?: boolean
  defaultSeed: number
  scenarios?: SavedScenario[]
  strategies?: SavedStrategy[]
  initial: { scenario: Scenario; strategy: Strategy; seed: number; scenarioId?: string; strategyId?: string; t?: number }
  lockScenario?: boolean
  actions?: SimActions
  /** Public runners: where to send someone who wants to fork. */
  fork?: { shortId?: string; loggedIn: boolean; loginHref: string; action?: (shortId: string) => Promise<Res<{ href: string }>> }
  heading?: string
  /** Keep ?scenario=&strategy=&seed=&t= in the address bar (the simulator page only). */
  syncUrl?: boolean
}

type Tab = 'params' | 'chart' | 'book' | 'metrics' | 'log'
const TABS: Array<[Tab, string]> = [['params', 'Parameters'], ['chart', 'Chart'], ['book', 'Book'], ['metrics', 'Metrics'], ['log', 'Log']]
const SPEEDS = [1, 10, 100, 1000]
const EVENTS_PER_SEC_AT_1X = 20

const download = (name: string, text: string, type = 'text/csv') => {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type }))
  a.download = name
  a.click()
  URL.revokeObjectURL(a.href)
}

export function Simulator(p: SimulatorProps) {
  const [scenario, setScenario] = useState<Scenario>(p.initial.scenario)
  const [strategy, setStrategy] = useState<Strategy>(p.initial.strategy)
  const [seed, setSeed] = useState(p.initial.seed)
  const [scenarioId, setScenarioId] = useState(p.initial.scenarioId)
  const [strategyId, setStrategyId] = useState(p.initial.strategyId)
  const [result, setResult] = useState<RunResult | null>(null)
  const [ranKey, setRanKey] = useState('')
  const [ranMs, setRanMs] = useState(0)
  const [running, setRunning] = useState(false)
  const [k, setK] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(100)
  const [tab, setTab] = useState<Tab>('params')
  const [showTrue, setShowTrue] = useState(true)
  const [pinned, setPinned] = useState<(Overlay & { label: string; pnl: number; startCash: number }) | null>(null)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'err'; text: string; href?: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const kRef = useRef(0)
  const [seedText, setSeedText] = useState(String(p.initial.seed))

  const sParsed = useMemo(() => scenarioSchema.safeParse(scenario), [scenario])
  const tParsed = useMemo(() => strategySchema.safeParse(strategy), [strategy])
  const seedOk = Number.isInteger(seed) && seed >= 0 && seed <= 2_147_483_647
  const problem = !sParsed.success ? `Scenario: ${sParsed.error.issues[0]!.path.join('.')} ${sParsed.error.issues[0]!.message}` : !tParsed.success ? `Strategy: ${tParsed.error.issues[0]!.path.join('.')} ${tParsed.error.issues[0]!.message}` : !seedOk ? 'The seed is a whole number from 0 to 2,147,483,647.' : null
  const inputsKey = JSON.stringify([scenario, strategy, seed])
  const stale = !!result && ranKey !== inputsKey
  const n = result ? result.events.length / COLS : 0
  const atEnd = !!result && k >= n

  const run = useCallback((startAt?: number) => {
    if (!sParsed.success || !tParsed.success || !seedOk) return
    setRunning(true)
    setMsg(null)
    setPlaying(false)
    setTimeout(() => {
      const t0 = performance.now()
      const res = runSimulation({ scenario: sParsed.data, strategy: tParsed.data, seed })
      setRanMs(Math.max(1, Math.round(performance.now() - t0)))
      setResult(res)
      setRanKey(JSON.stringify([scenario, strategy, seed]))
      const total = res.events.length / COLS
      const reduce = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
      const start = startAt !== undefined ? Math.min(startAt, total) : reduce ? total : 0
      kRef.current = start
      setK(start)
      setPlaying(startAt === undefined && !reduce)
      setRunning(false)
      setTab('chart')
    }, 20)
  }, [sParsed, tParsed, seedOk, seed, scenario, strategy])

  // Playback: one animation frame advances the cursor by (speed x 20) events per second of wall time. Simulated time itself never reads the clock.
  useEffect(() => {
    if (!playing || !result) return
    let raf = 0
    let last = performance.now()
    const total = result.events.length / COLS
    const step = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      kRef.current = Math.min(total, kRef.current + dt * EVENTS_PER_SEC_AT_1X * speed)
      setK(Math.floor(kRef.current))
      if (kRef.current >= total) { setPlaying(false); return }
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [playing, speed, result])

  const seek = useCallback((v: number) => { kRef.current = v; setK(v) }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (!result) return
      const typing = !!t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable) && !(t.tagName === 'INPUT' && (t as HTMLInputElement).type === 'range' && e.key === ' ')
      // A focused button or link keeps Space and Enter for itself; the arrow, Home and End keys are still ours.
      const pressable = !!t && /^(BUTTON|A)$/.test(t.tagName) && e.key === ' '
      if (typing || pressable) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === ' ') { e.preventDefault(); if (atEnd) { seek(0); setPlaying(true) } else setPlaying((x) => !x) }
      else if (e.key === 'ArrowRight') { e.preventDefault(); setPlaying(false); seek(Math.min(n, Math.floor(kRef.current) + (e.shiftKey ? 25 : 1))) }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); setPlaying(false); seek(Math.max(0, Math.floor(kRef.current) - (e.shiftKey ? 25 : 1))) }
      else if (e.key === 'Home') { e.preventDefault(); seek(0) }
      else if (e.key === 'End') { e.preventDefault(); setPlaying(false); seek(n) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [result, atEnd, n, seek])

  // Deep link: ?scenario=&strategy=&seed=&t= keeps the view restorable.
  useEffect(() => {
    if (!p.syncUrl || typeof window === 'undefined' || playing) return
    const u = new URL(window.location.href)
    if (scenarioId) u.searchParams.set('scenario', scenarioId); else u.searchParams.delete('scenario')
    if (strategyId) u.searchParams.set('strategy', strategyId); else u.searchParams.delete('strategy')
    u.searchParams.set('seed', String(seed))
    if (result) u.searchParams.set('t', String(k)); else u.searchParams.delete('t')
    window.history.replaceState(null, '', u)
  }, [p.syncUrl, scenarioId, strategyId, seed, result, playing, k])

  // Open straight into a run when the link names one.
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    if (p.initial.t !== undefined) run(p.initial.t)
  }, [p.initial.t, run])

  const fills = useMemo(() => (result ? makerFills(result.events) : []), [result])
  const cursorSec = result ? (k >= n ? result.series.mid.length - 1 : Math.floor(liveAtTime(result, k) / 1000)) : 0
  const live = result ? liveAt(result, k) : null

  const pin = () => {
    if (!result) return
    setPinned({ label: `Pinned: spread ${strategy.baseSpreadTicks}, risk ${strategy.riskAversion}`, mid: result.series.mid, equity: result.series.equity.map((v) => v - result.summary.startCash), inv: result.series.inv, pnl: result.summary.pnl.total, startCash: result.summary.startCash })
    setMsg({ tone: 'ok', text: 'Pinned. Change a parameter, run again with the same seed, and the two runs are drawn together.' })
  }

  const act = async <T extends object>(f: () => Promise<{ ok?: boolean; error?: string } & T>, okText: (r: T) => { text: string; href?: string }) => {
    setBusy(true)
    try {
      const r = await f()
      if (r.error || !r.ok) setMsg({ tone: 'err', text: r.error ?? 'That did not work.' })
      else setMsg({ tone: 'ok', ...okText(r as T) })
    } catch {
      setMsg({ tone: 'err', text: 'Something went wrong on our side. Try again.' })
    } finally { setBusy(false) }
  }
  // A saved id travels with the inputs only while the form still equals what was saved; once you edit, the edited parameters are what gets stored.
  const inputs = (): SimInputs => {
    const sc = p.scenarios?.find((x) => x.id === scenarioId)
    const st = p.strategies?.find((x) => x.id === strategyId)
    return {
      scenario: sParsed.data!, strategy: tParsed.data!, seed,
      scenarioId: sc && JSON.stringify(sc.params) === JSON.stringify(sParsed.data) ? scenarioId : undefined,
      strategyId: st && JSON.stringify(st.params) === JSON.stringify(tParsed.data) ? strategyId : undefined,
    }
  }
  const base = `/w/${p.slug}`
  const A = p.actions
  const canSave = p.mode === 'workspace' && p.canWrite && !!A && !problem

  const panel = (t: Tab) => cn(tab === t ? 'block' : 'hidden', 'lg:block')
  const pinnedOverlay: Overlay | null = pinned ? { label: pinned.label, mid: pinned.mid, inv: pinned.inv } : null

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{p.heading ?? 'Simulator'}</h1>
          <p className="mt-1 max-w-prose text-sm text-muted">Build a market, quote it, and see whether the maker survives. Everything here is synthetic and simulated: no real venue, no real money.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 rounded-md border border-line-strong bg-surface px-2">
            <label htmlFor="seed" className="text-xs text-muted">Seed</label>
            <input id="seed" inputMode="numeric" value={seedText} onChange={(e) => { setSeedText(e.target.value); const v = Number(e.target.value); if (e.target.value.trim() !== '' && Number.isInteger(v)) setSeed(v) }} aria-invalid={!seedOk || undefined} className="num h-9 w-28 bg-transparent text-sm outline-none" />
            <button type="button" className="rounded px-2 py-1 text-xs text-ink-2 hover:bg-surface-2" onClick={() => { void navigator.clipboard?.writeText(String(seed)); setCopied(true); setTimeout(() => setCopied(false), 1500) }} aria-label="Copy seed">{copied ? 'Copied' : 'Copy'}</button>
          </div>
          <Button type="button" onClick={() => run()} disabled={running || !!problem} className="h-10">{running ? 'Running' : result ? (stale ? 'Rerun with changes' : 'Run again') : 'Run simulation'}</Button>
        </div>
      </div>

      {problem && <p role="alert" className="rounded-md border border-err/40 bg-err-soft px-3 py-2 text-sm text-err">{problem}</p>}
      <div aria-live="polite" className="min-h-5 text-sm">
        {stale && <p className="rounded-md border border-warn/40 bg-warn-soft px-3 py-1.5 text-warn"><b>Stale.</b> The parameters changed after this run. Press Rerun to see the new result; the seed stays the same, so the difference is only your change.</p>}
        {!stale && result && <p className="text-xs text-muted">Ran {n.toLocaleString('en-US')} events in {ranMs} ms in your browser. Run fingerprint <span className="num">{result.hash}</span>: the same inputs always give this exact log.</p>}
        {msg && <p role={msg.tone === 'err' ? 'alert' : 'status'} className={cn('mt-1', msg.tone === 'err' ? 'text-err' : 'text-ok')}>{msg.text} {msg.href && <Link href={msg.href} className="underline">Open it</Link>}</p>}
      </div>

      <div role="tablist" aria-label="Simulator panels" className="flex gap-1 overflow-x-auto rounded-lg border border-line bg-surface p-1 lg:hidden">
        {TABS.map(([id, label]) => (
          <button key={id} role="tab" type="button" id={`tab-${id}`} aria-selected={tab === id} aria-controls={`panel-${id}`} onClick={() => setTab(id)} className={cn('h-10 min-w-0 flex-1 rounded-md px-1 text-[13px] font-medium', tab === id ? 'bg-accent text-accent-ink' : 'text-ink-2 hover:bg-surface-2')}>{label}</button>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)_330px]">
        <div id="panel-params" role="tabpanel" aria-labelledby="tab-params" className={cn(panel('params'), 'space-y-4 lg:max-h-[calc(100dvh-8rem)] lg:overflow-y-auto lg:pr-1')}>
          {p.mode === 'workspace' && (p.scenarios?.length || p.strategies?.length) ? (
            <div className="space-y-3 rounded-lg border border-line bg-surface p-3">
              <p className="text-sm font-semibold">Saved in this workspace</p>
              <div className="space-y-1">
                <label htmlFor="load-scn" className="text-xs text-muted">Scenario</label>
                <select id="load-scn" value={scenarioId ?? ''} onChange={(e) => { const s = p.scenarios?.find((x) => x.id === e.target.value); setScenarioId(s?.id); if (s) { setScenario(s.params); setSeed(s.seed); setSeedText(String(s.seed)) } }} className="h-9 w-full rounded-md border border-line-strong bg-surface px-2 text-sm">
                  <option value="">Unsaved scenario</option>{p.scenarios?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div className="space-y-1">
                <label htmlFor="load-str" className="text-xs text-muted">Strategy</label>
                <select id="load-str" value={strategyId ?? ''} onChange={(e) => { const s = p.strategies?.find((x) => x.id === e.target.value); setStrategyId(s?.id); if (s) setStrategy(s.params) }} className="h-9 w-full rounded-md border border-line-strong bg-surface px-2 text-sm">
                  <option value="">Unsaved strategy</option>{p.strategies?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
            </div>
          ) : null}
          <details open className="rounded-lg border border-line bg-surface"><summary className="cursor-pointer px-3 py-2 text-sm font-semibold">Strategy</summary><div className="border-t border-line p-3"><StrategyForm value={strategy} onChange={(s) => { setStrategy(s); }} /></div></details>
          <details open className="rounded-lg border border-line bg-surface"><summary className="cursor-pointer px-3 py-2 text-sm font-semibold">Scenario</summary><div className="border-t border-line p-3"><ScenarioForm value={scenario} onChange={setScenario} locked={p.lockScenario} /></div></details>
        </div>

        <div className="min-w-0 space-y-4">
          {!result ? (
            <div className={cn(panel('chart'), 'rounded-lg border border-dashed border-line-strong bg-surface px-6 py-14 text-center')}>
              <p className="text-lg font-semibold">Nothing has run yet</p>
              <p className="mx-auto mt-1 max-w-md text-sm text-muted">Pick a scenario and a strategy, then press Run simulation. The strategy posts bids and asks on the book while informed, noise and momentum traders trade against it.</p>
              <Button type="button" className="mt-5" onClick={() => run()} disabled={running || !!problem}>{running ? 'Running' : 'Run simulation'}</Button>
            </div>
          ) : (
            <>
              <div className="sticky top-0 z-10 -mx-1 space-y-2 bg-bg/95 px-1 pb-1 pt-1 backdrop-blur">
                <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Playback controls">
                  <Button type="button" variant="secondary" className="h-10 px-3" onClick={() => { setPlaying(false); seek(Math.max(0, k - 1)) }} aria-label="Step back one event" disabled={k <= 0}>◀ Step</Button>
                  <Button type="button" className="h-10 w-24" onClick={() => { if (atEnd) { seek(0); setPlaying(true) } else setPlaying((x) => !x) }} aria-pressed={playing}>{playing ? 'Pause' : atEnd ? 'Replay' : 'Play'}</Button>
                  <Button type="button" variant="secondary" className="h-10 px-3" onClick={() => { setPlaying(false); seek(Math.min(n, k + 1)) }} aria-label="Step forward one event" disabled={atEnd}>Step ▶</Button>
                  <label className="ml-1 flex items-center gap-1.5 text-sm text-muted">Speed
                    <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className="h-10 rounded-md border border-line-strong bg-surface px-2 text-sm text-ink">{SPEEDS.map((s) => <option key={s} value={s}>{s}×</option>)}</select>
                  </label>
                  <label className="ml-auto flex items-center gap-1.5 text-sm text-ink-2"><input type="checkbox" checked={showTrue} onChange={(e) => setShowTrue(e.target.checked)} className="size-4 accent-[var(--accent)]" />Show true probability</label>
                </div>
                <Timeline result={result} k={k} onSeek={(v) => { setPlaying(false); seek(v) }} />
                <p className="hidden text-xs text-muted lg:block">Keys: Space play or pause, ← → step one event (Shift for 25), Home and End jump.</p>
              </div>
              <div id="panel-chart" role="tabpanel" aria-labelledby="tab-chart" className={cn(panel('chart'), 'space-y-4')}>
                <PriceChart series={result.series} fills={fills} cursorSec={cursorSec} showTrue={showTrue} overlay={pinnedOverlay} horizonSec={result.horizonMs / 1000} />
                <InventoryChart series={result.series} cursorSec={cursorSec} cap={strategy.maxInventory} overlay={pinnedOverlay} />
              </div>
              <div className="grid gap-4 2xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                <div id="panel-book" role="tabpanel" aria-labelledby="tab-book" className={panel('book')}><Ladder events={result.events} k={k} /></div>
                <div id="panel-log" role="tabpanel" aria-labelledby="tab-log" className={cn(panel('log'), 'min-w-0')}><EventLog events={result.events} k={k} /></div>
              </div>
            </>
          )}
        </div>

        <div id="panel-metrics" role="tabpanel" aria-labelledby="tab-metrics" className={cn(panel('metrics'), 'space-y-4')}>
          {result && live && <MetricsPanel result={result} k={k} atEnd={atEnd} />}
          {result && (
            <section className="space-y-2 rounded-lg border border-line bg-surface p-3" aria-label="Save and share">
              <h2 className="text-sm font-semibold">Keep this run</h2>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="secondary" className="h-9" onClick={pin}>Pin as baseline</Button>
                {pinned && <Button type="button" variant="ghost" className="h-9" onClick={() => setPinned(null)}>Clear pin</Button>}
                <Button type="button" variant="secondary" className="h-9" onClick={() => download(`spreadcraft-seed-${seed}.csv`, eventsCsv(result.events))}>Export CSV</Button>
                {canSave && <Button type="button" className="h-9" disabled={busy || stale} onClick={() => act(() => A!.saveRun(inputs()), (r) => ({ text: (r as { cached?: boolean }).cached ? 'These exact inputs were already saved, so nothing was charged again.' : 'Run saved to this workspace.', href: `${base}/runs/${(r as { id: string }).id}` }))}>Save run</Button>}
                {canSave && <Button type="button" variant="secondary" className="h-9" disabled={busy} onClick={() => { const name = window.prompt('Name this scenario', scenario.title); if (name) void act(() => A!.saveScenario({ name, scenario: sParsed.data!, seed, id: scenarioId }), (r) => { setScenarioId((r as { id: string }).id); return { text: 'Scenario saved.', href: `${base}/scenarios/${(r as { id: string }).id}` } }) }}>Save scenario</Button>}
                {canSave && <Button type="button" variant="secondary" className="h-9" disabled={busy} onClick={() => { const name = window.prompt('Name this strategy', 'My strategy'); if (name) void act(() => A!.saveStrategy({ name, strategy: tParsed.data!, id: strategyId }), (r) => { setStrategyId((r as { id: string }).id); return { text: 'Strategy saved as a new version.', href: `${base}/strategies/${(r as { id: string }).id}` } }) }}>Save strategy</Button>}
                {canSave && scenarioId && <Button type="button" variant="secondary" className="h-9" disabled={busy || !p.verified} title={p.verified ? undefined : 'Verify your email to share'} onClick={() => act(() => A!.share(scenarioId), (r) => ({ text: `Shared at /s/${(r as { shortId: string }).shortId}. Anyone with the link can run it.`, href: `/s/${(r as { shortId: string }).shortId}` }))}>Share by link</Button>}
              </div>
              {p.mode === 'workspace' && !p.canWrite && <p className="text-xs text-muted">Your role is viewer, so saving is off. You can still run and export.</p>}
              {p.mode === 'workspace' && p.canWrite && stale && <p className="text-xs text-muted">Rerun before saving, so what is stored matches what you see.</p>}
              {p.mode === 'workspace' && !p.verified && <p className="text-xs text-muted">Sharing by link needs a verified email.</p>}
              {p.mode === 'public' && p.fork && (
                <div className="space-y-1 text-sm">
                  {p.fork.loggedIn && p.fork.action && p.fork.shortId
                    ? <Button type="button" className="h-9" disabled={busy} onClick={() => act(() => p.fork!.action!(p.fork!.shortId!), (r) => ({ text: 'Forked into your workspace.', href: (r as { href: string }).href }))}>Fork into my workspace</Button>
                    : <Link href={p.fork.loginHref} className="inline-flex h-9 items-center rounded-md bg-accent px-4 text-sm font-medium text-accent-ink hover:opacity-90">Log in to fork or save</Link>}
                  <p className="text-xs text-muted">Running is free and needs no account. Saving and forking need one.</p>
                </div>
              )}
            </section>
          )}
          {result && pinned && (
            <section className="space-y-2 rounded-lg border border-line bg-surface p-3" aria-label="Overlay of the pinned run and this run">
              <h2 className="text-sm font-semibold">Pinned run against this run</h2>
              <OverlayChart title="Profit and loss, in cents" lines={[{ label: pinned.label, values: pinned.equity ?? [] }, { label: 'This run', values: result.series.equity.map((v) => v - result.summary.startCash) }]} />
              <p className="text-xs text-muted">Pinned ended at <b className="num">{(pinned.pnl / 100).toFixed(2)}</b>, this run at <b className="num">{(result.summary.pnl.total / 100).toFixed(2)}</b> (dollars). {ranKey && stale ? 'This run is out of date.' : ''}</p>
            </section>
          )}
          {result && <ManySeeds scenario={scenario} strategy={strategy} seed={seed} problem={problem} p={p} inputs={inputs} act={act} />}
        </div>
      </div>
    </div>
  )
}

function liveAtTime(result: RunResult, k: number): number {
  return k <= 0 ? 0 : result.events[(Math.min(k, result.events.length / COLS) - 1) * COLS]!
}

/** A batch of N seeds, or a two-axis parameter sweep, computed here in the browser in small slices so the page stays responsive. */
function ManySeeds({ scenario, strategy, seed, problem, p, inputs, act }: {
  scenario: Scenario; strategy: Strategy; seed: number; problem: string | null; p: SimulatorProps; inputs: () => SimInputs
  act: <T extends object>(f: () => Promise<{ ok?: boolean; error?: string } & T>, okText: (r: T) => { text: string; href?: string }) => Promise<void>
}) {
  const [mode, setMode] = useState<'batch' | 'sweep'>('batch')
  const [nSeeds, setNSeeds] = useState(20)
  const [dist, setDist] = useState<Distribution | null>(null)
  const [axisX, setAxisX] = useState<string>('baseSpreadTicks')
  const [valsX, setValsX] = useState('2, 4, 6, 8, 12')
  const [axisY, setAxisY] = useState<string>('riskAversion')
  const [valsY, setValsY] = useState('0, 0.5, 1, 2')
  const [perCell, setPerCell] = useState(3)
  const [cells, setCells] = useState<SweepCell[] | null>(null)
  const [axes, setAxes] = useState<Array<{ key: string; values: number[] }>>([])
  const [working, setWorking] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const parseVals = (s: string) => s.split(/[,\s]+/).filter(Boolean).map(Number)

  const runBatchLocal = () => {
    setErr(null)
    const nn = Math.max(1, Math.min(100, Math.floor(nSeeds)))
    const pnls: number[] = []
    const step = (i: number) => {
      const end = Math.min(nn, i + 4)
      for (let s = i; s < end; s++) pnls.push(runSimulation({ scenario, strategy, seed: seed + s }, { log: false }).summary.pnl.total)
      if (end < nn) { setWorking(`Seed ${end} of ${nn}`); setTimeout(() => step(end), 0) } else { setDist(distribution(pnls, scenario.bankroll * 100)); setWorking(null) }
    }
    setWorking('Starting')
    setTimeout(() => step(0), 10)
  }
  const runSweepLocal = () => {
    setErr(null)
    const ax = [{ key: axisX, values: parseVals(valsX) }, ...(axisY && axisY !== 'none' ? [{ key: axisY, values: parseVals(valsY) }] : [])]
    if (ax.some((a) => a.values.length < 1 || a.values.length > 8 || a.values.some((v) => !Number.isFinite(v)))) return setErr('Each axis needs 1 to 8 numbers separated by commas.')
    if (ax.length === 2 && ax[0]!.key === ax[1]!.key) return setErr('Choose two different parameters.')
    const total = ax.reduce((x, a) => x * a.values.length, 1) * perCell
    if (total > 400) return setErr(`That is ${total} simulations. Keep it to 400 or fewer here.`)
    for (const a of ax) for (const v of a.values) { const r = strategySchema.safeParse({ ...strategy, [a.key]: v }); if (!r.success) return setErr(`${a.key} = ${v}: ${r.error.issues[0]!.message}`) }
    setWorking(`Running ${total} simulations`)
    setTimeout(() => { setCells(runSweep(scenario, strategy, ax as never, seed, perCell)); setAxes(ax); setWorking(null) }, 20)
  }
  const stats = dist && ([['Mean', dist.mean], ['Median', dist.median], ['5th percentile', dist.p5], ['95th percentile', dist.p95]] as const)
  const sel = 'h-9 rounded-md border border-line-strong bg-surface px-2 text-sm'
  return (
    <section className="space-y-3 rounded-lg border border-line bg-surface p-3" aria-label="Many seeds">
      <h2 className="text-sm font-semibold">Many seeds</h2>
      <div role="group" aria-label="Batch or sweep" className="flex gap-1">
        {(['batch', 'sweep'] as const).map((m) => <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)} className={cn('h-9 flex-1 rounded-md text-sm font-medium', mode === m ? 'bg-accent text-accent-ink' : 'border border-line-strong text-ink-2 hover:bg-surface-2')}>{m === 'batch' ? 'Batch of seeds' : 'Parameter sweep'}</button>)}
      </div>
      {mode === 'batch' ? (
        <div className="space-y-2">
          <div className="flex items-end gap-2">
            <div className="space-y-1"><label htmlFor="nseeds" className="text-xs text-muted">Seeds, from {seed} up (at most 100 here)</label><input id="nseeds" type="number" min={1} max={100} value={nSeeds} onChange={(e) => setNSeeds(Number(e.target.value))} className="num h-9 w-24 rounded-md border border-line-strong bg-surface px-2 text-sm" /></div>
            <Button type="button" variant="secondary" className="h-9" onClick={runBatchLocal} disabled={!!working || !!problem}>Run batch</Button>
          </div>
          {dist && stats && (
            <div className="space-y-2">
              <Histogram bins={dist.histogram} />
              <dl className="grid grid-cols-2 gap-2 text-sm">
                {stats.map(([l, v]) => <div key={l} className="rounded-md border border-line px-2 py-1"><dt className="text-xs text-muted">{l}</dt><dd className={cn('num font-semibold', v >= 0 ? 'text-ok' : 'text-err')}>{v >= 0 ? '+' : '-'}${Math.abs(v / 100).toFixed(2)}</dd></div>)}
                <div className="rounded-md border border-line px-2 py-1"><dt className="text-xs text-muted">Profitable seeds</dt><dd className="num font-semibold">{(dist.winRate * 100).toFixed(0)}%</dd></div>
                <div className="rounded-md border border-line px-2 py-1"><dt className="text-xs text-muted">Ruin (lose half)</dt><dd className="num font-semibold">{(dist.ruinProbability * 100).toFixed(0)}%</dd></div>
              </dl>
              {p.mode === 'workspace' && p.canWrite && p.actions && <Button type="button" variant="secondary" className="h-9" onClick={() => act(() => p.actions!.saveBatch({ ...inputs(), n: dist.n }), (r) => ({ text: 'Batch saved to this workspace.', href: `/w/${p.slug}/runs?batch=${(r as { id: string }).id}` }))}>Save batch to workspace</Button>}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          <div className="grid grid-cols-[1fr_1.4fr] gap-2">
            <div className="space-y-1"><label htmlFor="ax" className="text-xs text-muted">Across</label><select id="ax" className={cn(sel, 'w-full')} value={axisX} onChange={(e) => setAxisX(e.target.value)}>{SWEEP_KEYS.map((k) => <option key={k}>{k}</option>)}</select></div>
            <div className="space-y-1"><label htmlFor="axv" className="text-xs text-muted">Values</label><input id="axv" className={cn(sel, 'num w-full')} value={valsX} onChange={(e) => setValsX(e.target.value)} /></div>
            <div className="space-y-1"><label htmlFor="ay" className="text-xs text-muted">Down</label><select id="ay" className={cn(sel, 'w-full')} value={axisY} onChange={(e) => setAxisY(e.target.value)}><option value="none">No second axis</option>{SWEEP_KEYS.map((k) => <option key={k}>{k}</option>)}</select></div>
            <div className="space-y-1"><label htmlFor="ayv" className="text-xs text-muted">Values</label><input id="ayv" className={cn(sel, 'num w-full')} value={valsY} onChange={(e) => setValsY(e.target.value)} disabled={axisY === 'none'} /></div>
          </div>
          <div className="flex items-end gap-2">
            <div className="space-y-1"><label htmlFor="pc" className="text-xs text-muted">Seeds per cell</label><input id="pc" type="number" min={1} max={20} value={perCell} onChange={(e) => setPerCell(Math.max(1, Math.min(20, Number(e.target.value))))} className="num h-9 w-20 rounded-md border border-line-strong bg-surface px-2 text-sm" /></div>
            <Button type="button" variant="secondary" className="h-9" onClick={runSweepLocal} disabled={!!working || !!problem}>Run sweep</Button>
          </div>
          {cells && <Heatmap axes={axes} cells={cells} />}
          {cells && p.mode === 'workspace' && p.canWrite && p.actions && <Button type="button" variant="secondary" className="h-9" onClick={() => act(() => p.actions!.saveSweep({ ...inputs(), axes, seedsPerCell: perCell }), (r) => ({ text: 'Sweep saved to this workspace.', href: `/w/${p.slug}/sweeps/${(r as { id: string }).id}` }))}>Save sweep to workspace</Button>}
        </div>
      )}
      {working && <p role="status" className="text-xs text-muted">{working}</p>}
      {err && <p role="alert" className="text-xs text-err">{err}</p>}
    </section>
  )
}
