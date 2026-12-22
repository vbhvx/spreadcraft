'use client'
import { useEffect, useId, useState } from 'react'
import { EVENT_TYPES, STRATEGY_KINDS, SCENARIO_PRESETS, STRATEGY_PRESETS } from '@/engine'
import type { Scenario, Strategy } from '@/engine'
import { cn } from '@/lib/cn'

export interface NumSpec { path: string; label: string; min: number; max: number; step: number; hint: string; safe: string }

/** Every scenario parameter with a short explanation and a safe range, as SYSTEM_ARCH 2.6 asks. */
export const SCENARIO_FIELDS: Array<{ group: string; fields: NumSpec[] }> = [
  { group: 'Event and horizon', fields: [
    { path: 'horizonSec', label: 'Horizon (simulated seconds)', min: 60, max: 86400, step: 60, hint: 'How long the market trades before the event resolves.', safe: '600 to 3,600' },
  ] },
  { group: 'Hidden true probability', fields: [
    { path: 'latent.p0', label: 'Starting probability', min: 0.05, max: 0.95, step: 0.05, hint: 'Where the hidden true probability begins.', safe: '0.2 to 0.8' },
    { path: 'latent.driftPerHour', label: 'Drift (log-odds per hour)', min: -4, max: 4, step: 0.1, hint: 'A steady push up or down.', safe: '-1 to 1' },
    { path: 'latent.volPerSqrtHour', label: 'Volatility', min: 0, max: 4, step: 0.1, hint: 'How fast the true probability wanders.', safe: '0.3 to 1.5' },
    { path: 'latent.jumpsPerHour', label: 'News jumps per hour', min: 0, max: 30, step: 1, hint: 'Sudden shifts that leave quotes stale.', safe: '0 to 8' },
    { path: 'latent.jumpSize', label: 'Jump size', min: 0, max: 3, step: 0.1, hint: 'Typical size of a jump, in log-odds.', safe: '0.3 to 1' },
    { path: 'latent.convergence', label: 'Pull toward the outcome', min: 0, max: 1, step: 0.1, hint: 'In the last fifth of the horizon the probability heads for the result.', safe: '0 to 1' },
  ] },
  { group: 'Informed traders', fields: [
    { path: 'traders.informed.ratePerMin', label: 'Arrivals per minute', min: 0, max: 60, step: 0.5, hint: 'They see the true probability with some error and trade when your quote is off.', safe: '0 to 8' },
    { path: 'traders.informed.signalNoise', label: 'Signal error', min: 0, max: 0.3, step: 0.01, hint: 'How blurry their view of the truth is.', safe: '0.01 to 0.08' },
    { path: 'traders.informed.thresholdTicks', label: 'Edge needed (ticks)', min: 0, max: 20, step: 0.5, hint: 'They trade only past this edge, after fees.', safe: '1 to 4' },
    { path: 'traders.informed.maxSize', label: 'Largest order (shares)', min: 1, max: 500, step: 1, hint: 'Size grows with edge up to this.', safe: '10 to 50' },
  ] },
  { group: 'Noise traders', fields: [
    { path: 'traders.noise.ratePerMin', label: 'Arrivals per minute', min: 0, max: 120, step: 0.5, hint: 'Random buyers and sellers. They are why a maker earns anything.', safe: '3 to 20' },
    { path: 'traders.noise.meanSize', label: 'Average size (shares)', min: 1, max: 200, step: 1, hint: 'Sizes vary around this.', safe: '4 to 20' },
  ] },
  { group: 'Momentum traders', fields: [
    { path: 'traders.momentum.ratePerMin', label: 'Arrivals per minute', min: 0, max: 60, step: 0.5, hint: 'They chase recent price moves.', safe: '0 to 6' },
    { path: 'traders.momentum.lookback', label: 'Look-back (10 s steps)', min: 1, max: 20, step: 1, hint: 'How many steps of the mid they read.', safe: '3 to 8' },
    { path: 'traders.momentum.thresholdTicks', label: 'Move needed (ticks)', min: 0, max: 20, step: 0.5, hint: 'Smaller moves are ignored.', safe: '1 to 4' },
    { path: 'traders.momentum.size', label: 'Order size (shares)', min: 1, max: 200, step: 1, hint: 'Fixed size per order.', safe: '5 to 30' },
  ] },
  { group: 'Fees and bankroll', fields: [
    { path: 'fees.takerBps', label: 'Taker fee (basis points)', min: 0, max: 500, step: 5, hint: 'Paid by the trader who crosses the spread. 100 is 1% of notional.', safe: '0 to 200' },
    { path: 'fees.makerRebateBps', label: 'Maker rebate (basis points)', min: 0, max: 200, step: 5, hint: 'Paid to you when your resting order is hit.', safe: '0 to 50' },
    { path: 'bankroll', label: 'Starting bankroll ($)', min: 10, max: 1000000, step: 10, hint: 'Simulated cash. Orders that do not fit are rejected.', safe: '200 to 5,000' },
  ] },
]

export const STRATEGY_FIELDS: NumSpec[] = [
  { path: 'baseSpreadTicks', label: 'Base spread (ticks)', min: 1, max: 40, step: 1, hint: 'Gap between bid and ask. Wider earns more per fill and fills less often.', safe: '2 to 12' },
  { path: 'riskAversion', label: 'Risk aversion', min: 0, max: 5, step: 0.1, hint: 'How far inventory pushes both quotes away from fair value.', safe: '0 to 2' },
  { path: 'quoteSize', label: 'Quote size (shares)', min: 1, max: 1000, step: 1, hint: 'Shares posted on each side.', safe: '5 to 50' },
  { path: 'maxInventory', label: 'Max inventory (shares)', min: 1, max: 5000, step: 1, hint: 'Net YES position either way. Past it only the reducing side is quoted.', safe: '50 to 500' },
  { path: 'maxExposure', label: 'Max exposure ($)', min: 1, max: 1000000, step: 10, hint: 'Worst-case loss of the position plus the next order.', safe: '100 to 1,000' },
  { path: 'requoteThresholdTicks', label: 'Requote threshold (ticks)', min: 1, max: 10, step: 1, hint: 'A quote moves only when it would shift this far.', safe: '1 to 3' },
  { path: 'requoteIntervalSec', label: 'Requote timer (s)', min: 1, max: 120, step: 1, hint: 'Simulated seconds between routine quote checks.', safe: '2 to 30' },
  { path: 'terminalWiden', label: 'Terminal widening', min: 0, max: 4, step: 0.1, hint: 'Extra spread in the last fifth, when the price is about to jump to 0 or 1.', safe: '0 to 2' },
  { path: 'killDrawdown', label: 'Kill switch: drawdown ($)', min: 0, max: 1000000, step: 10, hint: 'Stop quoting when equity falls this far from its peak. 0 is off.', safe: '0, or 50 to 500' },
  { path: 'killLoss', label: 'Kill switch: total loss ($)', min: 0, max: 1000000, step: 10, hint: 'Stop quoting when the total loss reaches this. 0 is off.', safe: '0, or 100 to 800' },
]
const LADDER_FIELDS: NumSpec[] = [
  { path: 'ladderLevels', label: 'Ladder levels per side', min: 1, max: 5, step: 1, hint: 'How many prices on each side.', safe: '2 to 4' },
  { path: 'ladderGapTicks', label: 'Gap between levels (ticks)', min: 1, max: 10, step: 1, hint: 'Distance between neighbouring prices.', safe: '1 to 3' },
]

export function getPath(o: unknown, path: string): number {
  return path.split('.').reduce((a: any, k) => a?.[k], o as any) as number
}
export function setPath<T>(o: T, path: string, v: unknown): T {
  const [h, ...rest] = path.split('.')
  const src = o as Record<string, unknown>
  return { ...src, [h!]: rest.length ? setPath(src[h!], rest.join('.'), v) : v } as T
}

function NumField({ spec, value, onChange, disabled }: { spec: NumSpec; value: number; onChange: (v: number) => void; disabled?: boolean }) {
  const id = useId()
  const [text, setText] = useState(String(value))
  useEffect(() => { if (Number(text) !== value) setText(String(value)) }, [value]) // eslint-disable-line react-hooks/exhaustive-deps
  const n = Number(text)
  const bad = text.trim() === '' || !Number.isFinite(n) || n < spec.min || n > spec.max
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="flex items-baseline justify-between gap-2 text-sm font-medium"><span>{spec.label}</span><span className="text-[11px] font-normal text-muted">safe: {spec.safe}</span></label>
      <input
        id={id} type="number" inputMode="decimal" min={spec.min} max={spec.max} step={spec.step} value={text} disabled={disabled}
        aria-invalid={bad || undefined} aria-describedby={`${id}-h`}
        onChange={(e) => { setText(e.target.value); const v = Number(e.target.value); if (e.target.value.trim() !== '' && Number.isFinite(v)) onChange(v) }}
        className={cn('num h-9 w-full rounded-md border bg-surface px-2 text-sm disabled:opacity-60', bad ? 'border-err' : 'border-line-strong')}
      />
      <p id={`${id}-h`} className={cn('text-xs', bad ? 'text-err' : 'text-muted')}>{bad ? `Enter a number from ${spec.min} to ${spec.max}.` : spec.hint}</p>
    </div>
  )
}

const selectCls = 'h-9 w-full rounded-md border border-line-strong bg-surface px-2 text-sm disabled:opacity-60'

export function ScenarioForm({ value, onChange, locked }: { value: Scenario; onChange: (s: Scenario) => void; locked?: boolean }) {
  const tid = useId()
  const eid = useId()
  return (
    <div className="space-y-4">
      {locked && <p className="rounded-md border border-line bg-surface-2 px-3 py-2 text-xs text-ink-2">This scenario is shared read-only. Fork it into a workspace to change it. You can still change the strategy and the seed.</p>}
      {!locked && (
        <div className="space-y-1">
          <label htmlFor={`${eid}p`} className="text-sm font-medium">Start from a preset</label>
          <select id={`${eid}p`} className={selectCls} value="" onChange={(e) => { const p = SCENARIO_PRESETS[e.target.value]; if (p) onChange({ ...p, bankroll: value.bankroll }) }}>
            <option value="">Choose a preset</option>
            {Object.entries(SCENARIO_PRESETS).map(([k, p]) => <option key={k} value={k}>{p.title}</option>)}
          </select>
        </div>
      )}
      <div className="space-y-1">
        <label htmlFor={tid} className="text-sm font-medium">Scenario name</label>
        <input id={tid} value={value.title} maxLength={80} disabled={locked} onChange={(e) => onChange({ ...value, title: e.target.value })} className="h-9 w-full rounded-md border border-line-strong bg-surface px-2 text-sm disabled:opacity-60" />
      </div>
      <div className="space-y-1">
        <label htmlFor={eid} className="text-sm font-medium">Event type</label>
        <select id={eid} className={selectCls} value={value.eventType} disabled={locked} onChange={(e) => onChange({ ...value, eventType: e.target.value as Scenario['eventType'] })}>
          {EVENT_TYPES.map((t) => <option key={t} value={t}>{t[0]!.toUpperCase() + t.slice(1)}</option>)}
        </select>
        <p className="text-xs text-muted">A label only. It does not change the maths.</p>
      </div>
      {SCENARIO_FIELDS.map((g) => (
        <fieldset key={g.group} className="space-y-3 border-t border-line pt-3">
          <legend className="text-xs font-semibold uppercase tracking-wide text-muted">{g.group}</legend>
          {g.fields.map((f) => <NumField key={f.path} spec={f} value={getPath(value, f.path)} disabled={locked} onChange={(v) => onChange(setPath(value, f.path, v))} />)}
        </fieldset>
      ))}
    </div>
  )
}

export function StrategyForm({ value, onChange }: { value: Strategy; onChange: (s: Strategy) => void }) {
  const kid = useId()
  const pid = useId()
  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <label htmlFor={pid} className="text-sm font-medium">Start from a preset</label>
        <select id={pid} className={selectCls} value="" onChange={(e) => { const p = STRATEGY_PRESETS[e.target.value]; if (p) onChange(p) }}>
          <option value="">Choose a preset</option>
          <option value="baseline">Baseline: tight two ticks</option><option value="wide">Wide: eight ticks, skewed</option><option value="fixed">Fixed spread</option><option value="ladder">Ladder</option>
        </select>
      </div>
      <div className="space-y-1">
        <label htmlFor={kid} className="text-sm font-medium">Quoting model</label>
        <select id={kid} className={selectCls} value={value.kind} onChange={(e) => onChange({ ...value, kind: e.target.value as Strategy['kind'] })}>
          {STRATEGY_KINDS.map((k) => <option key={k} value={k}>{{ inventory_skew: 'Inventory skew (Avellaneda-Stoikov style)', fixed_spread: 'Fixed spread around fair value', ladder: 'Ladder of several levels', idle: 'Idle: never quotes' }[k]}</option>)}
        </select>
        <p className="text-xs text-muted">{{ inventory_skew: 'Shifts both quotes against your inventory and widens with volatility.', fixed_spread: 'Ignores inventory and volatility. Only the spread and size apply.', ladder: 'Posts several smaller orders at spaced prices.', idle: 'The do-nothing baseline: no quotes, no fills, no risk.' }[value.kind]}</p>
      </div>
      {value.kind !== 'idle' && (
        <div className="space-y-3 border-t border-line pt-3">
          {STRATEGY_FIELDS.map((f) => <NumField key={f.path} spec={f} value={getPath(value, f.path)} onChange={(v) => onChange(setPath(value, f.path, v))} />)}
          {value.kind === 'ladder' && LADDER_FIELDS.map((f) => <NumField key={f.path} spec={f} value={getPath(value, f.path)} onChange={(v) => onChange(setPath(value, f.path, v))} />)}
        </div>
      )}
    </div>
  )
}
