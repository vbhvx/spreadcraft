/** Curated public scenarios and strategies. Seeded once into library_items (operators curate them); every item is synthetic. */
import { one, query } from './db'
import { SCENARIO_PRESETS, STRATEGY_PRESETS, scenarioSchema, strategySchema } from '@/engine'

export interface LibraryItem { id: string; kind: 'scenario' | 'strategy'; title: string; blurb: string; tags: string[]; event_type: string | null; params: Record<string, unknown>; seed: number }

const S = (o: Record<string, unknown>) => scenarioSchema.parse(o)
const T = (o: Record<string, unknown>) => strategySchema.parse(o)

const SEED: Array<Omit<LibraryItem, 'params'> & { params: unknown }> = [
  { id: 'lib-baseline-vs-informed', kind: 'scenario', title: 'Baseline against informed traders', blurb: 'The tutorial market. A tight maker meets traders who know more than it does, and loses.', tags: ['tutorial', 'adverse selection'], event_type: 'economics', params: SCENARIO_PRESETS.baseline, seed: 42 },
  { id: 'lib-quiet-market', kind: 'scenario', title: 'Quiet market', blurb: 'Few informed traders and slow news. Tight spreads earn steadily here.', tags: ['calm', 'beginner'], event_type: 'economics', params: SCENARIO_PRESETS.quiet, seed: 7 },
  { id: 'lib-toxic-flow', kind: 'scenario', title: 'Toxic flow election night', blurb: 'Informed traders arrive often with size. Try to survive it with a wider spread.', tags: ['toxic', 'election'], event_type: 'election', params: SCENARIO_PRESETS.toxic, seed: 11 },
  { id: 'lib-newsy-final', kind: 'scenario', title: 'Newsy final', blurb: 'Eight news jumps an hour. Quotes go stale between headlines.', tags: ['news', 'jumps'], event_type: 'sports', params: SCENARIO_PRESETS.newsy, seed: 21 },
  { id: 'lib-late-drift', kind: 'scenario', title: 'Drifting to resolution', blurb: 'Probability drifts upward and converges hard near the horizon. Terminal widening matters.', tags: ['convergence', 'terminal risk'], event_type: 'technology', params: S({ title: 'Drifting to resolution', eventType: 'technology', latent: { p0: 0.4, driftPerHour: 1.2, volPerSqrtHour: 0.6, convergence: 0.9, jumpsPerHour: 1 } }), seed: 5 },
  { id: 'lib-thin-bankroll', kind: 'scenario', title: 'Thin bankroll', blurb: 'Only fifty simulated dollars. Watch collateral checks reject orders.', tags: ['collateral', 'limits'], event_type: 'weather', params: S({ title: 'Thin bankroll', eventType: 'weather', bankroll: 50 }), seed: 3 },
  { id: 'lib-fixed-spread', kind: 'strategy', title: 'Fixed four-tick spread', blurb: 'Posts bid and ask four ticks apart around fair value. Ignores inventory.', tags: ['baseline'], event_type: null, params: STRATEGY_PRESETS.fixed, seed: 42 },
  { id: 'lib-wide-skew', kind: 'strategy', title: 'Wide spread with inventory skew', blurb: 'Eight ticks and risk aversion 1. Gives up fills to avoid being picked off.', tags: ['defensive', 'skew'], event_type: null, params: STRATEGY_PRESETS.wide, seed: 42 },
  { id: 'lib-ladder', kind: 'strategy', title: 'Three-level ladder', blurb: 'Small sizes at three prices on each side to catch larger orders.', tags: ['ladder', 'depth'], event_type: null, params: STRATEGY_PRESETS.ladder, seed: 42 },
  { id: 'lib-guarded', kind: 'strategy', title: 'Guarded maker', blurb: 'Six-tick spread, strong skew, a drawdown kill switch and extra widening near resolution.', tags: ['kill switch', 'risk'], event_type: null, params: T({ baseSpreadTicks: 6, riskAversion: 1.5, killDrawdown: 150, killLoss: 300, terminalWiden: 2, maxInventory: 80 }), seed: 42 },
]

/** Idempotent: fills the library the first time it is read. */
export async function ensureLibrary(): Promise<void> {
  const n = (await one<{ n: number }>('SELECT count(*)::int AS n FROM library_items'))!.n
  if (n > 0) return
  for (const i of SEED) {
    await query(
      'INSERT INTO library_items(id, kind, title, blurb, tags, event_type, params, seed) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8) ON CONFLICT DO NOTHING',
      [i.id, i.kind, i.title, i.blurb, i.tags, i.event_type, JSON.stringify(i.params), i.seed],
    )
  }
}

export async function listLibrary(filter: { kind?: string; tag?: string; q?: string } = {}): Promise<LibraryItem[]> {
  await ensureLibrary()
  const q = filter.q?.trim() ? `%${filter.q.trim().replace(/[\\%_]/g, '\\$&')}%` : null
  return query<LibraryItem>(
    `SELECT id, kind, title, blurb, tags, event_type, params, seed::int AS seed FROM library_items
      WHERE ($1::text IS NULL OR kind = $1) AND ($2::text IS NULL OR $2 = ANY(tags) OR event_type = $2) AND ($3::text IS NULL OR title ILIKE $3 OR blurb ILIKE $3) ORDER BY kind, title`,
    [filter.kind === 'scenario' || filter.kind === 'strategy' ? filter.kind : null, filter.tag || null, q],
  )
}

export async function getLibraryItem(id: string): Promise<LibraryItem | null> {
  await ensureLibrary()
  return (await one<LibraryItem>('SELECT id, kind, title, blurb, tags, event_type, params, seed::int AS seed FROM library_items WHERE id = $1', [id])) ?? null
}
