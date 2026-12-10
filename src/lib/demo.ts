import { SCENARIO_PRESETS, STRATEGY_PRESETS, runSimulation } from '@/engine'
import { usd } from './format'

let cached: { baseline: ReturnType<typeof runSimulation>; wide: ReturnType<typeof runSimulation> } | undefined

/** The tutorial pair, computed by the real engine (seed 42, same scenario): the tight baseline and the widened strategy. Cached per process. */
export function tutorialPair() {
  cached ??= {
    baseline: runSimulation({ scenario: SCENARIO_PRESETS.baseline!, strategy: STRATEGY_PRESETS.baseline!, seed: 42 }),
    wide: runSimulation({ scenario: SCENARIO_PRESETS.baseline!, strategy: STRATEGY_PRESETS.wide!, seed: 42 }),
  }
  return cached
}

export function tutorialText(): string {
  const { baseline: b, wide: w } = tutorialPair()
  const row = (l: string, v: string) => `${l.padEnd(20)}${v.padStart(10)}`
  return [
    'seed 42, baseline maker, 2-tick spread',
    row('fills', String(b.summary.fills.count)), row('spread captured', usd(b.summary.pnl.spreadCapture, true)), row('inventory marked', usd(b.summary.pnl.inventory, true)), row('settlement', usd(b.summary.pnl.settlement, true)), row('total', usd(b.summary.pnl.total, true)),
    '', 'seed 42, widened to 8 ticks', row('fills', String(w.summary.fills.count)), row('total', usd(w.summary.pnl.total, true)),
  ].join('\n')
}
