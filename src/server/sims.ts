/** Scenarios, strategies, runs, batches, sweeps, sharing and quotas. Everything is scoped to one workspace. Time inside a run is simulated time only. */
import { randomBytes } from 'node:crypto'
import { audit } from './audit'
import { getSubscription } from './billing'
import { ulid } from './crypto'
import { one, query, tx } from './db'
import type { Tx } from './db'
import { AppError } from './errors'
import { inputHash, paramsHash } from './hashing'
import type { UserRow } from './identity'
import { getLibraryItem } from './library'
import { notify } from './notifications'
import { requireRole } from './workspaces'
import type { WorkspaceRow } from './workspaces'
import { COLS, ENGINE_VERSION, SWEEP_KEYS, eventsCsv, distribution, runBatch, runSimulation, runSweep, scenarioSchema, strategySchema } from '@/engine'
import type { RunResult, Scenario, Strategy, SweepAxis, SweepKey } from '@/engine'
import { PLANS } from '@/lib/plans'
import type { Plan } from '@/lib/plans'

export { eventsCsv }
export interface Actor { user: UserRow; ip?: string; via?: 'session' | 'api_key' }
const who = (a: Actor) => ({ actorType: (a.via === 'api_key' ? 'api_key' : 'user') as 'user' | 'api_key', actorId: a.user.id, actorLabel: a.user.handle, ip: a.ip })
const wsScope = (ws: WorkspaceRow) => `w:${ws.id}`
const newId = (p: string) => `${p}_${ulid()}`

// -------------------------------------------------------------------------------------------------------------- validation

function zodMessage(e: { issues: Array<{ path: PropertyKey[]; message: string }> }): string {
  const i = e.issues[0]!
  return `${i.path.map(String).join('.') || 'value'}: ${i.message}`
}
export function parseScenario(raw: unknown): Scenario {
  if (JSON.stringify(raw ?? {}).length > 64 * 1024) throw new AppError('UNPROCESSABLE', 'Scenario JSON is larger than 64 KB.')
  const r = scenarioSchema.safeParse(raw ?? {})
  if (!r.success) throw new AppError('UNPROCESSABLE', `Invalid scenario parameters. ${zodMessage(r.error)}`, { code: 'invalid_params' })
  return r.data
}
export function parseStrategy(raw: unknown): Strategy {
  if (JSON.stringify(raw ?? {}).length > 64 * 1024) throw new AppError('UNPROCESSABLE', 'Strategy JSON is larger than 64 KB.')
  const r = strategySchema.safeParse(raw ?? {})
  if (!r.success) throw new AppError('UNPROCESSABLE', `Invalid strategy parameters. ${zodMessage(r.error)}`, { code: 'invalid_params' })
  return r.data
}
export function parseSeed(raw: unknown, fallback: number): number {
  if (raw === undefined || raw === null || raw === '') return fallback
  const n = typeof raw === 'string' ? Number(raw) : raw
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > 2_147_483_647) throw new AppError('UNPROCESSABLE', 'The seed is a whole number from 0 to 2,147,483,647.', { code: 'invalid_params' })
  return n
}
const nameOf = (raw: unknown, what: string): string => {
  const s = String(raw ?? '').trim()
  if (s.length < 1 || s.length > 80) throw new AppError('BAD_REQUEST', `Name the ${what} (1 to 80 characters).`)
  return s
}

// ---------------------------------------------------------------------------------------------------------------- quotas

export const periodOf = (d = new Date()): string => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`

export async function planOf(ws: WorkspaceRow): Promise<Plan> {
  return PLANS[(await getSubscription(ws.owner_id)).plan]
}

export interface Usage { period: string; runs: number; batchSeeds: number; computeMs: number; plan: Plan }
export async function getUsage(ws: WorkspaceRow, now = new Date()): Promise<Usage> {
  const period = periodOf(now)
  const r = await one<{ runs: number; batch_seeds: number; compute_ms: number }>('SELECT runs, batch_seeds, compute_ms FROM usage_counters WHERE workspace_id = $1 AND period = $2', [ws.id, period])
  return { period, runs: r?.runs ?? 0, batchSeeds: r?.batch_seeds ?? 0, computeMs: Number(r?.compute_ms ?? 0), plan: await planOf(ws) }
}

/** Spend quota atomically: the conditional UPDATE fails when the meter would pass its limit, so two racing requests cannot both slip through. */
async function consume(t: Tx, ws: WorkspaceRow, plan: Plan, d: { runs?: number; seeds?: number; ms: number }): Promise<void> {
  const period = periodOf()
  await t.rows('INSERT INTO usage_counters(workspace_id, period) VALUES ($1,$2) ON CONFLICT DO NOTHING', [ws.id, period])
  const r = await t.rows(
    `UPDATE usage_counters SET runs = runs + $3, batch_seeds = batch_seeds + $4, compute_ms = compute_ms + $5
      WHERE workspace_id = $1 AND period = $2 AND runs + $3 <= $6 AND batch_seeds + $4 <= $7 RETURNING runs`,
    [ws.id, period, d.runs ?? 0, d.seeds ?? 0, d.ms, plan.runsPerMonth, plan.batchSeedsPerMonth],
  )
  if (!r.length) {
    const u = (await t.one<{ runs: number; batch_seeds: number }>('SELECT runs, batch_seeds FROM usage_counters WHERE workspace_id = $1 AND period = $2', [ws.id, period]))!
    const what = (d.runs ?? 0) > 0 ? `${plan.runsPerMonth - u.runs} runs` : `${plan.batchSeedsPerMonth - u.batch_seeds} batch seeds`
    throw new AppError('QUOTA_EXCEEDED', `The ${plan.name} plan has ${what} left this month and this needs more. Upgrade in Billing, or wait for the next month.`, { code: 'quota_exceeded', runs_left: plan.runsPerMonth - u.runs, seeds_left: plan.batchSeedsPerMonth - u.batch_seeds })
  }
}

// ------------------------------------------------------------------------------------------------------------- scenarios

export interface ScenarioRow { id: string; workspace_id: string; name: string; params: Scenario; params_hash: string; engine_version: string; seed: number; visibility: 'private' | 'link' | 'public'; forked_from: string | null; is_sample: boolean; version: number; created_by: string | null; created_at: Date; updated_at: Date }
const SC_COLS = 'id, workspace_id, name, params, params_hash, engine_version, seed::int AS seed, visibility, forked_from, is_sample, version, created_by, created_at, updated_at'

export const listScenarios = (ws: WorkspaceRow) => query<ScenarioRow & { runs: number; short_id: string | null }>(
  `SELECT ${SC_COLS.split(', ').map((c) => `s.${c.replace('seed::int AS seed', 'seed::int AS seed')}`).join(', ')}, (SELECT count(*)::int FROM runs r WHERE r.scenario_id = s.id) AS runs, (SELECT short_id FROM shares x WHERE x.scenario_id = s.id) AS short_id
     FROM scenarios s WHERE s.workspace_id = $1 ORDER BY s.updated_at DESC`, [ws.id])

export async function getScenario(ws: WorkspaceRow, id: string): Promise<ScenarioRow & { short_id: string | null; expires_at: Date | null }> {
  const r = await one<ScenarioRow & { short_id: string | null; expires_at: Date | null }>(
    `SELECT ${SC_COLS.split(', ').map((c) => `s.${c}`).join(', ')}, x.short_id, x.expires_at FROM scenarios s LEFT JOIN shares x ON x.scenario_id = s.id WHERE s.id = $1 AND s.workspace_id = $2`, [id, ws.id])
  if (!r) throw new AppError('NOT_FOUND', 'Scenario not found.')
  return r
}

async function assertRoom(table: 'scenarios' | 'strategies', ws: WorkspaceRow): Promise<void> {
  const plan = await planOf(ws)
  const n = (await one<{ n: number }>(`SELECT count(*)::int AS n FROM ${table} WHERE workspace_id = $1`, [ws.id]))!.n
  const cap = plan[table]
  if (n >= cap) throw new AppError('QUOTA_EXCEEDED', `The ${plan.name} plan holds ${cap} ${table} per workspace. Delete some or upgrade.`, { code: 'quota_exceeded' })
}

export async function createScenario(a: Actor, ws: WorkspaceRow, input: { name: unknown; params: unknown; seed?: unknown; forkedFrom?: string }): Promise<ScenarioRow> {
  requireRole(ws, 'member', 'create scenarios')
  const params = parseScenario(input.params)
  const name = nameOf(input.name, 'scenario')
  const seed = parseSeed(input.seed, ws.default_seed)
  await assertRoom('scenarios', ws)
  const id = newId('scn')
  const row = (await one<ScenarioRow>(
    `INSERT INTO scenarios(id, workspace_id, name, params, params_hash, engine_version, seed, forked_from, created_by) VALUES ($1,$2,$3,$4::jsonb,$5,$6,$7,$8,$9) RETURNING ${SC_COLS}`,
    [id, ws.id, name, JSON.stringify(params), paramsHash(params), ENGINE_VERSION, seed, input.forkedFrom ?? null, a.user.id],
  ))!
  await audit({ scope: wsScope(ws), ...who(a), action: 'scenario.create', target: id, metadata: { name } })
  return row
}

/** Optimistic concurrency: `version` must match, otherwise 409 and nothing changes. */
export async function updateScenario(a: Actor, ws: WorkspaceRow, id: string, input: { name?: unknown; params?: unknown; seed?: unknown; version: number }): Promise<ScenarioRow> {
  requireRole(ws, 'member', 'edit scenarios')
  const cur = await getScenario(ws, id)
  const params = input.params === undefined ? cur.params : parseScenario(input.params)
  const name = input.name === undefined ? cur.name : nameOf(input.name, 'scenario')
  const seed = input.seed === undefined ? cur.seed : parseSeed(input.seed, cur.seed)
  const r = await one<ScenarioRow>(
    `UPDATE scenarios SET name = $3, params = $4::jsonb, params_hash = $5, seed = $6, version = version + 1, updated_at = now() WHERE id = $1 AND workspace_id = $2 AND version = $7 RETURNING ${SC_COLS}`,
    [id, ws.id, name, JSON.stringify(params), paramsHash(params), seed, input.version],
  )
  if (!r) throw new AppError('CONFLICT', 'This scenario changed since you opened it. Reload to see the newer version.', { code: 'version_conflict' })
  await audit({ scope: wsScope(ws), ...who(a), action: 'scenario.update', target: id, metadata: { version: r.version } })
  return r
}

export async function deleteScenario(a: Actor, ws: WorkspaceRow, id: string): Promise<void> {
  requireRole(ws, 'member', 'delete scenarios')
  const s = await getScenario(ws, id)
  const used = (await one<{ n: number }>('SELECT count(*)::int AS n FROM runs WHERE scenario_id = $1', [id]))!.n
  if (used > 0) throw new AppError('CONFLICT', `${used} saved run${used === 1 ? '' : 's'} use this scenario. Delete them first; runs keep their own copy of the inputs, so you can also keep both.`, { code: 'in_use' })
  await query('DELETE FROM scenarios WHERE id = $1 AND workspace_id = $2', [id, ws.id])
  await audit({ scope: wsScope(ws), ...who(a), action: 'scenario.delete', target: id, metadata: { name: s.name } })
}

/** Copy a scenario from this workspace into itself, or from a shared link or the library. */
export async function forkScenarioInto(a: Actor, ws: WorkspaceRow, src: { name: string; params: unknown; seed: number; from: string; ownerId?: string | null; srcWorkspaceId?: string }): Promise<ScenarioRow> {
  const row = await createScenario(a, ws, { name: `${src.name} (fork)`.slice(0, 80), params: src.params, seed: src.seed, forkedFrom: src.from })
  if (src.ownerId && src.ownerId !== a.user.id) {
    await notify(src.ownerId, 'forked', `${a.user.name || a.user.handle} forked "${src.name}"`, 'A shared scenario of yours was forked into another workspace.', undefined, `fork:${row.id}`, src.srcWorkspaceId)
  }
  await audit({ scope: wsScope(ws), ...who(a), action: 'scenario.fork', target: row.id, metadata: { from: src.from } })
  return row
}

export async function forkScenario(a: Actor, ws: WorkspaceRow, id: string): Promise<ScenarioRow> {
  const s = await getScenario(ws, id)
  return forkScenarioInto(a, ws, { name: s.name, params: s.params, seed: s.seed, from: s.id })
}

export async function forkLibraryItem(a: Actor, ws: WorkspaceRow, libId: string): Promise<{ kind: 'scenario' | 'strategy'; id: string }> {
  const it = await getLibraryItem(libId)
  if (!it) throw new AppError('NOT_FOUND', 'Library item not found.')
  if (it.kind === 'scenario') return { kind: 'scenario', id: (await forkScenarioInto(a, ws, { name: it.title, params: it.params, seed: it.seed, from: it.id })).id }
  const s = await createStrategy(a, ws, { name: it.title, params: it.params, note: `Forked from the library: ${it.title}`, forkedFrom: it.id })
  return { kind: 'strategy', id: s.id }
}

export async function shareScenario(a: Actor, ws: WorkspaceRow, id: string, expiresInDays?: number): Promise<{ shortId: string }> {
  requireRole(ws, 'member', 'share scenarios')
  if (!a.user.email_verified_at) throw new AppError('EMAIL_UNVERIFIED', 'Verify your email before you share a scenario publicly.')
  if (expiresInDays !== undefined && (!Number.isInteger(expiresInDays) || expiresInDays < 1 || expiresInDays > 365)) throw new AppError('BAD_REQUEST', 'Expiry is 1 to 365 days.')
  const s = await getScenario(ws, id)
  const existing = await one<{ short_id: string }>('SELECT short_id FROM shares WHERE scenario_id = $1', [id])
  if (existing && expiresInDays === undefined) return { shortId: existing.short_id }
  const alphabet = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const shortId = Array.from(randomBytes(10), (b) => alphabet[b % alphabet.length]).join('')
  await tx(async (t) => {
    await t.rows('DELETE FROM shares WHERE scenario_id = $1', [id])
    await t.rows(`INSERT INTO shares(short_id, scenario_id, expires_at, created_by) VALUES ($1,$2, CASE WHEN $3::int IS NULL THEN NULL ELSE now() + ($3::int * interval '1 day') END, $4)`, [shortId, id, expiresInDays ?? null, a.user.id])
    await t.rows(`UPDATE scenarios SET visibility = 'link' WHERE id = $1`, [id])
  })
  await audit({ scope: wsScope(ws), ...who(a), action: 'scenario.share', target: id, metadata: { shortId, name: s.name } })
  return { shortId }
}

export async function unshareScenario(a: Actor, ws: WorkspaceRow, id: string): Promise<void> {
  requireRole(ws, 'member', 'stop sharing scenarios')
  await getScenario(ws, id)
  await query('DELETE FROM shares WHERE scenario_id = $1', [id])
  await query(`UPDATE scenarios SET visibility = 'private' WHERE id = $1`, [id])
  await audit({ scope: wsScope(ws), ...who(a), action: 'scenario.unshare', target: id })
}

export interface SharedScenario { shortId: string; scenarioId: string; name: string; params: Scenario; seed: number; ownerId: string | null; workspaceId: string; author: string; gone: boolean }
/** Public lookup. An expired link answers `gone` so the page can show a friendly 410. Returns null for a link that never existed. */
export async function getShared(shortId: string): Promise<SharedScenario | null> {
  if (!/^[A-Za-z0-9]{10}$/.test(shortId)) return null
  const r = await one<{ scenario_id: string; name: string; params: Scenario; seed: number; created_by: string | null; workspace_id: string; expires_at: Date | null; author: string | null }>(
    `SELECT x.scenario_id, s.name, s.params, s.seed::int AS seed, s.created_by, s.workspace_id, x.expires_at, u.name AS author FROM shares x JOIN scenarios s ON s.id = x.scenario_id LEFT JOIN users u ON u.id = s.created_by WHERE x.short_id = $1`, [shortId])
  if (!r) return null
  return { shortId, scenarioId: r.scenario_id, name: r.name, params: r.params, seed: r.seed, ownerId: r.created_by, workspaceId: r.workspace_id, author: r.author || 'A Spreadcraft user', gone: !!r.expires_at && r.expires_at.getTime() <= Date.now() }
}

// ------------------------------------------------------------------------------------------------------------- strategies

export interface StrategyRow { id: string; name: string; current_version: number; is_sample: boolean; forked_from: string | null; created_at: Date; params: Strategy; version_id: string; note: string }
export interface VersionRow { id: string; version: number; params: Strategy; note: string; created_at: Date }

export const listStrategies = (ws: WorkspaceRow) => query<StrategyRow & { runs: number }>(
  `SELECT s.id, s.name, s.current_version, s.is_sample, s.forked_from, s.created_at, v.params, v.id AS version_id, v.note,
          (SELECT count(*)::int FROM runs r WHERE r.strategy_version_id IN (SELECT id FROM strategy_versions WHERE strategy_id = s.id)) AS runs
     FROM strategies s JOIN strategy_versions v ON v.strategy_id = s.id AND v.version = s.current_version WHERE s.workspace_id = $1 ORDER BY s.created_at DESC`, [ws.id])

export async function getStrategy(ws: WorkspaceRow, id: string): Promise<{ strategy: StrategyRow; versions: VersionRow[] }> {
  const s = await one<StrategyRow>(
    `SELECT s.id, s.name, s.current_version, s.is_sample, s.forked_from, s.created_at, v.params, v.id AS version_id, v.note FROM strategies s JOIN strategy_versions v ON v.strategy_id = s.id AND v.version = s.current_version WHERE s.id = $1 AND s.workspace_id = $2`, [id, ws.id])
  if (!s) throw new AppError('NOT_FOUND', 'Strategy not found.')
  const versions = await query<VersionRow>('SELECT id, version, params, note, created_at FROM strategy_versions WHERE strategy_id = $1 ORDER BY version DESC', [id])
  return { strategy: s, versions }
}

export async function createStrategy(a: Actor, ws: WorkspaceRow, input: { name: unknown; params: unknown; note?: unknown; forkedFrom?: string }): Promise<StrategyRow> {
  requireRole(ws, 'member', 'create strategies')
  const params = parseStrategy(input.params)
  const name = nameOf(input.name, 'strategy')
  await assertRoom('strategies', ws)
  const id = newId('str')
  await tx(async (t) => {
    await t.rows('INSERT INTO strategies(id, workspace_id, name, forked_from, created_by) VALUES ($1,$2,$3,$4,$5)', [id, ws.id, name, input.forkedFrom ?? null, a.user.id])
    await t.rows(`INSERT INTO strategy_versions(id, strategy_id, version, params, params_hash, note) VALUES ($1,$2,1,$3::jsonb,$4,$5)`, [newId('sv'), id, JSON.stringify(params), paramsHash(params), String(input.note ?? '').slice(0, 200)])
  })
  await audit({ scope: wsScope(ws), ...who(a), action: 'strategy.create', target: id, metadata: { name } })
  return (await getStrategy(ws, id)).strategy
}

/** A change is a new immutable version. Saving parameters identical to the current version returns it unchanged. */
export async function addStrategyVersion(a: Actor, ws: WorkspaceRow, id: string, input: { params: unknown; note?: unknown; name?: unknown }): Promise<StrategyRow> {
  requireRole(ws, 'member', 'edit strategies')
  const cur = await getStrategy(ws, id)
  const params = parseStrategy(input.params)
  const h = paramsHash(params)
  if (input.name !== undefined && String(input.name).trim() !== cur.strategy.name) await query('UPDATE strategies SET name = $2 WHERE id = $1', [id, nameOf(input.name, 'strategy')])
  if (h === paramsHash(cur.strategy.params)) return (await getStrategy(ws, id)).strategy
  const next = cur.strategy.current_version + 1
  await tx(async (t) => {
    await t.rows(`INSERT INTO strategy_versions(id, strategy_id, version, params, params_hash, note) VALUES ($1,$2,$3,$4::jsonb,$5,$6)`, [newId('sv'), id, next, JSON.stringify(params), h, String(input.note ?? '').slice(0, 200)])
    await t.rows('UPDATE strategies SET current_version = $2 WHERE id = $1', [id, next])
  })
  await audit({ scope: wsScope(ws), ...who(a), action: 'strategy.version', target: id, metadata: { version: next } })
  return (await getStrategy(ws, id)).strategy
}

export async function deleteStrategy(a: Actor, ws: WorkspaceRow, id: string): Promise<void> {
  requireRole(ws, 'member', 'delete strategies')
  const s = await getStrategy(ws, id)
  await query('DELETE FROM strategies WHERE id = $1 AND workspace_id = $2', [id, ws.id])
  await audit({ scope: wsScope(ws), ...who(a), action: 'strategy.delete', target: id, metadata: { name: s.strategy.name } })
}

// ------------------------------------------------------------------------------------------------------------------- runs

export interface RunRow {
  id: string; workspace_id: string; scenario_id: string | null; strategy_version_id: string | null; scenario_name: string; strategy_name: string
  scenario_params: Scenario; strategy_params: Strategy; seed: number; engine_version: string; input_hash: string; summary: RunResult['summary']
  series: CompactSeries; event_count: number; hash: string; compute_ms: number; batch_id: string | null; note: string; created_by: string | null; created_at: Date
}
export interface CompactSeries { step: number; equity: number[]; mid: number[]; p: number[]; inv: number[] }
const RUN_LIST = 'id, scenario_id, strategy_version_id, scenario_name, strategy_name, seed::int AS seed, engine_version, summary, event_count, hash, compute_ms, note, created_by, created_at, input_hash'

/** At most `max` evenly spaced points (always including the last), so a stored run stays small. */
export function compactSeries(r: RunResult, max = 240): CompactSeries {
  const n = r.series.equity.length
  const step = Math.max(1, Math.ceil(n / max))
  const idx: number[] = []
  for (let i = 0; i < n; i += step) idx.push(i)
  if (idx[idx.length - 1] !== n - 1) idx.push(n - 1)
  const pick = (a: number[]) => idx.map((i) => a[i]!)
  return { step, equity: pick(r.series.equity), mid: pick(r.series.mid), p: pick(r.series.p), inv: pick(r.series.inv) }
}

export interface RunInputs { scenarioId?: unknown; strategyVersionId?: unknown; strategyId?: unknown; scenario?: unknown; strategy?: unknown; seed?: unknown; note?: unknown }
interface Resolved { scenario: Scenario; strategy: Strategy; seed: number; scenarioId: string | null; scenarioName: string; versionId: string | null; strategyName: string; engine: string }

async function activeEngine(): Promise<string> {
  return (await one<{ version: string }>(`SELECT version FROM engine_versions WHERE status = 'active' ORDER BY released_at DESC LIMIT 1`))?.version ?? ENGINE_VERSION
}

async function resolveInputs(ws: WorkspaceRow, i: RunInputs): Promise<Resolved> {
  let scenario: Scenario
  let scenarioId: string | null = null
  let scenarioName = 'Unsaved scenario'
  let seedDefault = ws.default_seed
  if (typeof i.scenarioId === 'string' && i.scenarioId) {
    const s = await getScenario(ws, i.scenarioId)
    scenario = s.params
    scenarioId = s.id
    scenarioName = s.name
    seedDefault = s.seed
  } else scenario = parseScenario(i.scenario)
  let strategy: Strategy
  let versionId: string | null = null
  let strategyName = 'Unsaved strategy'
  const vid = typeof i.strategyVersionId === 'string' && i.strategyVersionId ? i.strategyVersionId : null
  const sid = typeof i.strategyId === 'string' && i.strategyId ? i.strategyId : null
  if (vid || sid) {
    const v = await one<{ id: string; params: Strategy; name: string; version: number }>(
      vid
        ? `SELECT v.id, v.params, s.name, v.version FROM strategy_versions v JOIN strategies s ON s.id = v.strategy_id WHERE v.id = $1 AND s.workspace_id = $2`
        : `SELECT v.id, v.params, s.name, v.version FROM strategies s JOIN strategy_versions v ON v.strategy_id = s.id AND v.version = s.current_version WHERE s.id = $1 AND s.workspace_id = $2`,
      [vid ?? sid, ws.id])
    if (!v) throw new AppError('NOT_FOUND', 'Strategy version not found.')
    strategy = v.params
    versionId = v.id
    strategyName = `${v.name} v${v.version}`
  } else strategy = parseStrategy(i.strategy)
  return { scenario, strategy, seed: parseSeed(i.seed, seedDefault), scenarioId, scenarioName, versionId, strategyName, engine: await activeEngine() }
}

const timed = <T>(f: () => T): [T, number] => {
  const t0 = performance.now()
  const out = f()
  return [out, Math.max(1, Math.round(performance.now() - t0))]
}

/** Save a run. The server recomputes it from the inputs (never trusting numbers from the browser). A duplicate returns the existing run without spending quota. */
export async function saveRun(a: Actor, ws: WorkspaceRow, i: RunInputs): Promise<{ run: RunRow; cached: boolean }> {
  requireRole(ws, 'member', 'save runs')
  const r = await resolveInputs(ws, i)
  const key = inputHash(r.scenario, r.strategy, r.seed, r.engine)
  const dup = await one<RunRow>('SELECT * FROM runs WHERE workspace_id = $1 AND input_hash = $2', [ws.id, key])
  if (dup) return { run: dup, cached: true }
  const plan = await planOf(ws)
  const [res, ms] = timed(() => runSimulation({ scenario: r.scenario, strategy: r.strategy, seed: r.seed }))
  const id = newId('run')
  const run = await tx(async (t) => {
    await consume(t, ws, plan, { runs: 1, ms })
    return (await t.one<RunRow>(
      `INSERT INTO runs(id, workspace_id, scenario_id, strategy_version_id, scenario_name, strategy_name, scenario_params, strategy_params, seed, engine_version, input_hash, summary, series, event_count, hash, compute_ms, note, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9,$10,$11,$12::jsonb,$13::jsonb,$14,$15,$16,$17,$18) RETURNING *`,
      [id, ws.id, r.scenarioId, r.versionId, r.scenarioName, r.strategyName, JSON.stringify(r.scenario), JSON.stringify(r.strategy), r.seed, r.engine, key, JSON.stringify(res.summary), JSON.stringify(compactSeries(res)), res.events.length / COLS, res.hash, ms, String(i.note ?? '').slice(0, 200), a.user.id],
    ))!
  })
  await audit({ scope: wsScope(ws), ...who(a), action: 'run.create', target: id, metadata: { seed: r.seed, pnl: Math.round(res.summary.pnl.total) } })
  return { run, cached: false }
}

export interface RunListItem { id: string; scenario_id: string | null; scenario_name: string; strategy_name: string; seed: number; engine_version: string; summary: RunResult['summary']; event_count: number; hash: string; compute_ms: number; note: string; created_at: Date; input_hash: string }
export const listRuns = (ws: WorkspaceRow, o: { limit?: number; before?: Date; scenarioId?: string } = {}) => query<RunListItem>(
  `SELECT ${RUN_LIST} FROM runs WHERE workspace_id = $1 AND ($2::timestamptz IS NULL OR created_at < $2) AND ($4::text IS NULL OR scenario_id = $4) ORDER BY created_at DESC, id DESC LIMIT $3`, [ws.id, o.before ?? null, Math.min(o.limit ?? 50, 200), o.scenarioId ?? null])

export async function getRun(ws: WorkspaceRow, id: string): Promise<RunRow> {
  const r = await one<RunRow>('SELECT * FROM runs WHERE id = $1 AND workspace_id = $2', [id, ws.id])
  if (!r) throw new AppError('NOT_FOUND', 'Run not found.')
  return r
}

export async function getRunsByIds(ws: WorkspaceRow, ids: string[]): Promise<RunRow[]> {
  if (!ids.length) return []
  const rows = await query<RunRow>('SELECT * FROM runs WHERE workspace_id = $1 AND id = ANY($2)', [ws.id, ids])
  return ids.map((i) => rows.find((r) => r.id === i)).filter((r): r is RunRow => !!r)
}

export async function deleteRun(a: Actor, ws: WorkspaceRow, id: string): Promise<void> {
  requireRole(ws, 'member', 'delete runs')
  await getRun(ws, id)
  await query('DELETE FROM runs WHERE id = $1 AND workspace_id = $2', [id, ws.id])
  await audit({ scope: wsScope(ws), ...who(a), action: 'run.delete', target: id })
}

/** Regenerate a stored run from its inputs and check it against the stored hash. */
export function replayRun(run: Pick<RunRow, 'scenario_params' | 'strategy_params' | 'seed' | 'hash'>): { result: RunResult; matches: boolean } {
  const result = runSimulation({ scenario: run.scenario_params, strategy: run.strategy_params, seed: run.seed })
  return { result, matches: result.hash === run.hash }
}

export async function getEngineVersions() {
  return query<{ version: string; status: string; notes: string; released_at: Date }>('SELECT version, status, notes, released_at FROM engine_versions ORDER BY released_at DESC')
}

// ----------------------------------------------------------------------------------------------------------------- batches

export interface BatchRow { id: string; scenario_name: string; strategy_name: string; scenario_params: Scenario; strategy_params: Strategy; engine_version: string; first_seed: number; n_seeds: number; aggregate: BatchAggregate; compute_ms: number; created_at: Date; scenario_id: string | null }
export interface BatchAggregate { dist: ReturnType<typeof distribution>; avgFills: number; avgDrawdown: number; avgAdverseTicks10s: number; avgInventoryMax: number; pnlBySeed: Array<[number, number]> }

export async function createBatch(a: Actor, ws: WorkspaceRow, i: RunInputs & { n?: unknown }): Promise<BatchRow> {
  requireRole(ws, 'member', 'run batches')
  const r = await resolveInputs(ws, i)
  const plan = await planOf(ws)
  const n = Number(i.n)
  if (!Number.isInteger(n) || n < 1) throw new AppError('UNPROCESSABLE', 'n is a whole number of seeds, at least 1.', { code: 'invalid_params' })
  if (n > plan.batchMax) throw new AppError('UNPROCESSABLE', `A batch on the ${plan.name} plan holds at most ${plan.batchMax} seeds.`, { code: 'invalid_params' })
  if (r.seed + n - 1 > 2_147_483_647) throw new AppError('UNPROCESSABLE', 'The seed range runs past the largest seed.', { code: 'invalid_params' })
  const [b, ms] = timed(() => runBatch(r.scenario, r.strategy, r.seed, n))
  const avg = (f: (s: (typeof b.summaries)[number]) => number) => b.summaries.reduce((x, s) => x + f(s), 0) / n
  const aggregate: BatchAggregate = {
    dist: { ...b.dist, pnls: [] }, avgFills: avg((s) => s.fills.count), avgDrawdown: avg((s) => s.maxDrawdown), avgAdverseTicks10s: avg((s) => s.adverse.ticks10s), avgInventoryMax: avg((s) => s.inventory.max),
    pnlBySeed: b.seeds.map((s, k) => [s, b.summaries[k]!.pnl.total] as [number, number]),
  }
  const id = newId('bat')
  const row = await tx(async (t) => {
    await consume(t, ws, plan, { seeds: n, ms })
    return (await t.one<BatchRow>(
      `INSERT INTO batches(id, workspace_id, scenario_id, scenario_name, strategy_name, scenario_params, strategy_params, engine_version, first_seed, n_seeds, aggregate, compute_ms, created_by)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,$9,$10,$11::jsonb,$12,$13) RETURNING id, scenario_id, scenario_name, strategy_name, scenario_params, strategy_params, engine_version, first_seed::int AS first_seed, n_seeds, aggregate, compute_ms, created_at`,
      [id, ws.id, r.scenarioId, r.scenarioName, r.strategyName, JSON.stringify(r.scenario), JSON.stringify(r.strategy), r.engine, r.seed, n, JSON.stringify(aggregate), ms, a.user.id],
    ))!
  })
  await audit({ scope: wsScope(ws), ...who(a), action: 'batch.create', target: id, metadata: { seeds: n } })
  await notify(a.user.id, 'run_finished', `Batch of ${n} seeds finished`, `${r.scenarioName} with ${r.strategyName}: mean P&L ${(aggregate.dist.mean / 100).toFixed(2)}.`, `/w/${ws.slug}/runs?batch=${id}`, `batch:${id}`, ws.id)
  return row
}

export const listBatches = (ws: WorkspaceRow, limit = 20) => query<BatchRow>(
  `SELECT id, scenario_id, scenario_name, strategy_name, scenario_params, strategy_params, engine_version, first_seed::int AS first_seed, n_seeds, aggregate, compute_ms, created_at FROM batches WHERE workspace_id = $1 ORDER BY created_at DESC LIMIT $2`, [ws.id, limit])
export async function getBatch(ws: WorkspaceRow, id: string): Promise<BatchRow> {
  const r = await one<BatchRow>(`SELECT id, scenario_id, scenario_name, strategy_name, scenario_params, strategy_params, engine_version, first_seed::int AS first_seed, n_seeds, aggregate, compute_ms, created_at FROM batches WHERE id = $1 AND workspace_id = $2`, [id, ws.id])
  if (!r) throw new AppError('NOT_FOUND', 'Batch not found.')
  return r
}

// ----------------------------------------------------------------------------------------------------------------- sweeps

export interface SweepRow { id: string; scenario_name: string; strategy_name: string; scenario_params: Scenario; strategy_params: Strategy; engine_version: string; axes: SweepAxis[]; first_seed: number; seeds_per_cell: number; cells: ReturnType<typeof runSweep>; cells_total: number; cells_done: number; compute_ms: number; created_at: Date; scenario_id: string | null }
const SW_COLS = 'id, scenario_id, scenario_name, strategy_name, scenario_params, strategy_params, engine_version, axes, first_seed::int AS first_seed, seeds_per_cell, cells, cells_total, cells_done, compute_ms, created_at'

export async function createSweep(a: Actor, ws: WorkspaceRow, i: RunInputs & { axes?: unknown; seedsPerCell?: unknown }): Promise<SweepRow> {
  requireRole(ws, 'member', 'run sweeps')
  const r = await resolveInputs(ws, i)
  const plan = await planOf(ws)
  if (!Array.isArray(i.axes) || i.axes.length < 1 || i.axes.length > 2) throw new AppError('UNPROCESSABLE', 'A sweep has one or two axes.', { code: 'invalid_params' })
  const axes: SweepAxis[] = i.axes.map((x: { key?: unknown; values?: unknown }) => {
    if (!SWEEP_KEYS.includes(x.key as SweepKey)) throw new AppError('UNPROCESSABLE', `An axis is one of ${SWEEP_KEYS.join(', ')}.`, { code: 'invalid_params' })
    const values = Array.isArray(x.values) ? x.values.map(Number) : []
    if (values.length < 1 || values.length > 10 || values.some((v) => !Number.isFinite(v))) throw new AppError('UNPROCESSABLE', 'Each axis has 1 to 10 numeric values.', { code: 'invalid_params' })
    return { key: x.key as SweepKey, values }
  })
  if (axes.length === 2 && axes[0]!.key === axes[1]!.key) throw new AppError('UNPROCESSABLE', 'The two axes must differ.', { code: 'invalid_params' })
  const seedsPerCell = Number(i.seedsPerCell ?? 3)
  if (!Number.isInteger(seedsPerCell) || seedsPerCell < 1 || seedsPerCell > 50) throw new AppError('UNPROCESSABLE', 'Seeds per cell is 1 to 50.', { code: 'invalid_params' })
  const cellsTotal = axes.reduce((x, ax) => x * ax.values.length, 1)
  const total = cellsTotal * seedsPerCell
  if (total > plan.sweepRuns) throw new AppError('UNPROCESSABLE', `This sweep is ${total} simulations. The ${plan.name} plan allows ${plan.sweepRuns} per sweep.`, { code: 'grid_too_large' })
  // Validate each cell's strategy before spending anything.
  for (const ax of axes) for (const v of ax.values) parseStrategy({ ...r.strategy, [ax.key]: v })
  const [cells, ms] = timed(() => runSweep(r.scenario, r.strategy, axes, r.seed, seedsPerCell))
  const id = newId('swp')
  const row = await tx(async (t) => {
    await consume(t, ws, plan, { seeds: total, ms })
    return (await t.one<SweepRow>(
      `INSERT INTO sweeps(id, workspace_id, scenario_id, scenario_name, strategy_name, scenario_params, strategy_params, engine_version, axes, first_seed, seeds_per_cell, cells, cells_total, cells_done, compute_ms, created_by)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,$9::jsonb,$10,$11,$12::jsonb,$13,$13,$14,$15) RETURNING ${SW_COLS}`,
      [id, ws.id, r.scenarioId, r.scenarioName, r.strategyName, JSON.stringify(r.scenario), JSON.stringify(r.strategy), r.engine, JSON.stringify(axes), r.seed, seedsPerCell, JSON.stringify(cells), cellsTotal, ms, a.user.id],
    ))!
  })
  await audit({ scope: wsScope(ws), ...who(a), action: 'sweep.create', target: id, metadata: { cells: cellsTotal, seedsPerCell } })
  await notify(a.user.id, 'run_finished', `Sweep of ${cellsTotal} cells finished`, `${r.scenarioName} with ${r.strategyName}.`, `/w/${ws.slug}/sweeps/${id}`, `sweep:${id}`, ws.id)
  return row
}

export const listSweeps = (ws: WorkspaceRow, limit = 20) => query<SweepRow>(`SELECT ${SW_COLS} FROM sweeps WHERE workspace_id = $1 ORDER BY created_at DESC LIMIT $2`, [ws.id, limit])
export async function getSweep(ws: WorkspaceRow, id: string): Promise<SweepRow> {
  const r = await one<SweepRow>(`SELECT ${SW_COLS} FROM sweeps WHERE id = $1 AND workspace_id = $2`, [id, ws.id])
  if (!r) throw new AppError('NOT_FOUND', 'Sweep not found.')
  return r
}
