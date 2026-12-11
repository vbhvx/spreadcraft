import { runSimulation } from './sim'
import type { Summary } from './sim'
import type { Scenario, Strategy } from './params'

export interface Distribution {
  n: number
  mean: number
  median: number
  p5: number
  p95: number
  stdev: number
  min: number
  max: number
  winRate: number
  /** Share of seeds whose final equity ended below `ruinThreshold` cents of the starting cash lost. */
  ruinProbability: number
  histogram: Array<{ from: number; to: number; count: number }>
  pnls: number[]
}

export function quantile(sorted: number[], q: number): number {
  if (!sorted.length) return 0
  const pos = (sorted.length - 1) * q
  const lo = Math.floor(pos)
  const hi = Math.ceil(pos)
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo)
}

/** Distribution of final P&L (cents). Ruin means losing at least half the bankroll. */
export function distribution(pnls: number[], bankrollCents: number, bins = 12): Distribution {
  const n = pnls.length
  const sorted = [...pnls].sort((a, b) => a - b)
  const mean = pnls.reduce((a, v) => a + v, 0) / Math.max(1, n)
  const sd = Math.sqrt(pnls.reduce((a, v) => a + (v - mean) ** 2, 0) / Math.max(1, n))
  const min = sorted[0] ?? 0
  const max = sorted[n - 1] ?? 0
  const w = (max - min) / bins || 1
  const histogram = Array.from({ length: bins }, (_, i) => ({ from: min + i * w, to: min + (i + 1) * w, count: 0 }))
  for (const v of pnls) histogram[Math.min(bins - 1, Math.floor((v - min) / w))]!.count++
  return {
    n, mean, median: quantile(sorted, 0.5), p5: quantile(sorted, 0.05), p95: quantile(sorted, 0.95), stdev: sd, min, max,
    winRate: pnls.filter((v) => v > 0).length / Math.max(1, n),
    ruinProbability: pnls.filter((v) => v <= -bankrollCents / 2).length / Math.max(1, n),
    histogram, pnls,
  }
}

export interface BatchResult { seeds: number[]; summaries: Summary[]; dist: Distribution }

/** Run seeds first, first+1, ... in order; each seed is independent so the aggregate is deterministic. */
export function runBatch(scenario: Scenario, strategy: Strategy, firstSeed: number, count: number): BatchResult {
  const seeds: number[] = []
  const summaries: Summary[] = []
  for (let i = 0; i < count; i++) {
    const seed = firstSeed + i
    seeds.push(seed)
    summaries.push(runSimulation({ scenario, strategy, seed }, { log: false }).summary)
  }
  return { seeds, summaries, dist: distribution(summaries.map((s) => s.pnl.total), scenario.bankroll * 100) }
}

export const SWEEP_KEYS = ['baseSpreadTicks', 'riskAversion', 'quoteSize', 'maxInventory'] as const
export type SweepKey = (typeof SWEEP_KEYS)[number]
export interface SweepAxis { key: SweepKey; values: number[] }
export interface SweepCell { x: number; y: number; params: Record<string, number>; mean: number; p5: number; p95: number; fills: number; ruin: number }

/** Cartesian grid over one or two axes, each cell a small batch of seeds. */
export function runSweep(scenario: Scenario, strategy: Strategy, axes: SweepAxis[], firstSeed: number, seedsPerCell: number): SweepCell[] {
  const ax = axes[0]!
  const ay = axes[1] ?? { key: ax.key, values: [strategy[ax.key]] }
  const cells: SweepCell[] = []
  for (let yi = 0; yi < ay.values.length; yi++) {
    for (let xi = 0; xi < ax.values.length; xi++) {
      const params: Record<string, number> = { [ax.key]: ax.values[xi]!, ...(axes[1] ? { [ay.key]: ay.values[yi]! } : {}) }
      const b = runBatch(scenario, { ...strategy, ...params }, firstSeed, seedsPerCell)
      cells.push({ x: xi, y: yi, params, mean: b.dist.mean, p5: b.dist.p5, p95: b.dist.p95, fills: b.summaries.reduce((a, s) => a + s.fills.count, 0) / seedsPerCell, ruin: b.dist.ruinProbability })
    }
  }
  return cells
}
