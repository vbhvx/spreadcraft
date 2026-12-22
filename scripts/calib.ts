import { runBatch, runSimulation, defaultScenario, STRATEGY_PRESETS } from '../src/engine'

const sc = defaultScenario()
const t0 = performance.now()
const r = runSimulation({ scenario: sc, strategy: STRATEGY_PRESETS.baseline!, seed: 42 })
console.log('events', r.events.length / 8, 'ms', Math.round(performance.now() - t0), 'hash', r.hash)
console.log(JSON.stringify(r.summary, null, 1))
for (const name of ['baseline', 'wide', 'fixed', 'ladder']) {
  const b = runBatch(sc, STRATEGY_PRESETS[name]!, 1, 40)
  console.log(name, 'mean', Math.round(b.dist.mean), 'median', Math.round(b.dist.median), 'p5', Math.round(b.dist.p5), 'p95', Math.round(b.dist.p95), 'fills', b.summaries.reduce((a, s) => a + s.fills.count, 0) / 40, 'win', b.dist.winRate)
}
