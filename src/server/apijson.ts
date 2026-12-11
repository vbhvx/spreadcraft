import { iso } from './apictx'
import type { BatchRow, RunRow, SweepRow } from './sims'

export const runJson = (r: Pick<RunRow, 'id' | 'scenario_name' | 'strategy_name' | 'seed' | 'engine_version' | 'summary' | 'event_count' | 'hash' | 'created_at'> & { scenario_id: string | null }) => ({
  id: r.id, scenarioId: r.scenario_id, scenario: r.scenario_name, strategy: r.strategy_name, seed: r.seed, engineVersion: r.engine_version, summary: r.summary, eventCount: r.event_count, hash: r.hash, createdAt: iso(r.created_at),
})

export const batchJson = (b: BatchRow) => ({
  id: b.id, scenario: b.scenario_name, strategy: b.strategy_name, engineVersion: b.engine_version, firstSeed: b.first_seed, seeds: b.n_seeds, createdAt: iso(b.created_at),
  aggregate: { n: b.aggregate.dist.n, mean: b.aggregate.dist.mean, median: b.aggregate.dist.median, p5: b.aggregate.dist.p5, p95: b.aggregate.dist.p95, stdev: b.aggregate.dist.stdev, winRate: b.aggregate.dist.winRate, ruinProbability: b.aggregate.dist.ruinProbability, avgFills: b.aggregate.avgFills, avgDrawdown: b.aggregate.avgDrawdown },
})

export const sweepJson = (s: SweepRow) => ({ id: s.id, scenario: s.scenario_name, strategy: s.strategy_name, axes: s.axes, seedsPerCell: s.seeds_per_cell, cellsTotal: s.cells_total, cellsDone: s.cells_done, engineVersion: s.engine_version, createdAt: iso(s.created_at) })
