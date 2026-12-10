import { STRATEGY_PRESETS, runSimulation, scenarioSchema } from '@/engine'
import type { LibraryItem } from '@/server/library'
import { canon } from './canon'

export interface Preview { spark: number[]; baseline: number; wide: number; events: number; hash: string }
const cache = new Map<string, Preview>()

/** Plays a library scenario with the tight and the wide preset so Explore can show what each does. Cached per process; deterministic. */
export function previewOf(item: LibraryItem): Preview {
  const key = `${item.id}:${canon(item.params)}:${item.seed}`
  const hit = cache.get(key)
  if (hit) return hit
  const scenario = scenarioSchema.parse(item.params)
  const a = runSimulation({ scenario, strategy: STRATEGY_PRESETS.baseline!, seed: item.seed })
  const b = runSimulation({ scenario, strategy: STRATEGY_PRESETS.wide!, seed: item.seed }, { log: false })
  const step = Math.max(1, Math.floor(a.series.mid.length / 60))
  const p: Preview = { spark: a.series.mid.filter((_, i) => i % step === 0), baseline: a.summary.pnl.total, wide: b.summary.pnl.total, events: a.events.length / 8, hash: a.hash }
  cache.set(key, p)
  return p
}
