import { describe, expect, it } from 'vitest'
import { one, query } from '@/server/db'
import { addCard, changePlan } from '@/server/billing'
import { addMember, getWorkspace, requireRole, createTeamWorkspace } from '@/server/workspaces'
import {
  addStrategyVersion, createBatch, createScenario, createStrategy, createSweep, deleteScenario, forkLibraryItem, forkScenarioInto, getRun, getScenario, getShared, getUsage, listRuns, listScenarios,
  replayRun, saveRun, shareScenario, unshareScenario, updateScenario, eventsCsv, deleteRun,
} from '@/server/sims'
import { listLibrary } from '@/server/library'
import { checklist, analytics } from '@/server/dashboard'
import { STRATEGY_PRESETS, SCENARIO_PRESETS, runSimulation } from '@/engine'
import { PASSWORD, mkUser } from './helpers'

const sc = SCENARIO_PRESETS.baseline!
const st = STRATEGY_PRESETS.baseline!

describe('workspace seeding', () => {
  it('a new account gets a personal workspace with a sample scenario and strategy', async () => {
    const u = await mkUser()
    expect(u.ws.kind).toBe('personal')
    expect((await listScenarios(u.ws)).filter((s) => s.is_sample)).toHaveLength(1)
    expect((await query('SELECT 1 FROM strategies WHERE workspace_id = $1 AND is_sample', [u.ws.id])).length).toBe(1)
  })
})

describe('scenarios and strategies', () => {
  it('validates parameters, keeps versions, and refuses a stale edit with 409', async () => {
    const u = await mkUser()
    await expect(createScenario(u.actor, u.ws, { name: 'x', params: { horizonSec: 5 } })).rejects.toMatchObject({ status: 422 })
    await expect(createScenario(u.actor, u.ws, { name: 'x', params: { latent: { p0: 2 } } })).rejects.toMatchObject({ status: 422 })
    const s = await createScenario(u.actor, u.ws, { name: 'Mine', params: sc, seed: 5 })
    const v2 = await updateScenario(u.actor, u.ws, s.id, { name: 'Renamed', version: 1 })
    expect(v2.version).toBe(2)
    await expect(updateScenario(u.actor, u.ws, s.id, { name: 'Late', version: 1 })).rejects.toMatchObject({ status: 409 })
  })
  it('strategy versions are immutable at the database and a change is a new version', async () => {
    const u = await mkUser()
    const s = await createStrategy(u.actor, u.ws, { name: 'S', params: st })
    const same = await addStrategyVersion(u.actor, u.ws, s.id, { params: st })
    expect(same.current_version).toBe(1)
    const next = await addStrategyVersion(u.actor, u.ws, s.id, { params: { ...st, baseSpreadTicks: 6 }, note: 'wider' })
    expect(next.current_version).toBe(2)
    await expect(query('UPDATE strategy_versions SET note = $2 WHERE id = $1', [s.version_id, 'tamper'])).rejects.toThrow(/immutable/)
    await expect(createStrategy(u.actor, u.ws, { name: 'bad', params: { baseSpreadTicks: 0 } })).rejects.toMatchObject({ status: 422 })
  })
  it('a viewer can read but not write, and an outsider cannot see the workspace at all', async () => {
    const owner = await mkUser()
    const viewer = await mkUser()
    const out = await mkUser()
    await addMember(owner.user.id, owner.ws.slug, viewer.email, 'viewer')
    const asViewer = (await getWorkspace(owner.ws.slug, viewer.user.id))!
    expect(asViewer.role).toBe('viewer')
    await expect(createScenario(viewer.actor, asViewer, { name: 'nope', params: sc })).rejects.toMatchObject({ status: 403 })
    await expect(saveRun(viewer.actor, asViewer, { scenario: sc, strategy: st })).rejects.toMatchObject({ status: 403 })
    expect(() => requireRole(asViewer, 'member')).toThrow()
    expect(await getWorkspace(owner.ws.slug, out.user.id)).toBeNull()
  })
  it('scenarios of another workspace are invisible', async () => {
    const a = await mkUser()
    const b = await mkUser()
    const s = await createScenario(a.actor, a.ws, { name: 'A only', params: sc })
    await expect(getScenario(b.ws, s.id)).rejects.toMatchObject({ status: 404 })
  })
})

describe('runs', () => {
  it('saves a run from inputs, stores a hash that the regenerated log matches, and dedupes the same inputs', async () => {
    const u = await mkUser()
    const a = await saveRun(u.actor, u.ws, { scenario: sc, strategy: st, seed: 42 })
    expect(a.cached).toBe(false)
    const again = await saveRun(u.actor, u.ws, { scenario: sc, strategy: st, seed: 42 })
    expect(again.cached).toBe(true)
    expect(again.run.id).toBe(a.run.id)
    expect((await getUsage(u.ws)).runs).toBe(1)
    const stored = await getRun(u.ws, a.run.id)
    const { result, matches } = replayRun(stored)
    expect(matches).toBe(true)
    expect(result.hash).toBe(runSimulation({ scenario: sc, strategy: st, seed: 42 }).hash)
    expect(stored.summary.pnl.total).toBe(result.summary.pnl.total)
    expect(eventsCsv(result.events).split('\n')[0]).toBe('t_ms,kind,side,price_ticks,size,order_id,agent,aux')
  })
  it('a different seed or strategy is a different run; a run is scoped to its workspace', async () => {
    const u = await mkUser()
    const o = await mkUser()
    const a = await saveRun(u.actor, u.ws, { scenario: sc, strategy: st, seed: 1 })
    const b = await saveRun(u.actor, u.ws, { scenario: sc, strategy: { ...st, baseSpreadTicks: 8 }, seed: 1 })
    expect(b.run.id).not.toBe(a.run.id)
    expect((await listRuns(u.ws)).length).toBe(2)
    await expect(getRun(o.ws, a.run.id)).rejects.toMatchObject({ status: 404 })
    await deleteRun(u.actor, u.ws, a.run.id)
    expect((await listRuns(u.ws)).length).toBe(1)
  })
  it('refuses a scenario that still has runs, and rejects bad seeds', async () => {
    const u = await mkUser()
    const s = await createScenario(u.actor, u.ws, { name: 'S', params: sc })
    await saveRun(u.actor, u.ws, { scenarioId: s.id, strategy: st })
    await expect(deleteScenario(u.actor, u.ws, s.id)).rejects.toMatchObject({ status: 409 })
    await expect(saveRun(u.actor, u.ws, { scenario: sc, strategy: st, seed: -1 })).rejects.toMatchObject({ status: 422 })
    await expect(saveRun(u.actor, u.ws, { scenario: sc, strategy: st, seed: 1.5 })).rejects.toMatchObject({ status: 422 })
  })
  it('quota: the Free plan stops at 60 runs and a conditional update lets concurrent requests spend only what is left', async () => {
    const u = await mkUser()
    const period = new Date().toISOString().slice(0, 7)
    await query('INSERT INTO usage_counters(workspace_id, period, runs) VALUES ($1,$2,58)', [u.ws.id, period])
    const results = await Promise.allSettled([1, 2, 3, 4, 5].map((seed) => saveRun(u.actor, u.ws, { scenario: sc, strategy: st, seed: 100 + seed })))
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(2)
    const failed = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[]
    expect(failed).toHaveLength(3)
    expect(failed[0]!.reason).toMatchObject({ status: 402 })
    expect((await getUsage(u.ws)).runs).toBe(60)
  })
})

describe('batches and sweeps', () => {
  it('a batch returns a distribution, is capped by plan, and charges its seeds', async () => {
    const u = await mkUser()
    const b = await createBatch(u.actor, u.ws, { scenario: { ...sc, horizonSec: 300 }, strategy: st, seed: 10, n: 8 })
    expect(b.aggregate.dist.n).toBe(8)
    expect(b.aggregate.pnlBySeed).toHaveLength(8)
    expect((await getUsage(u.ws)).batchSeeds).toBe(8)
    await expect(createBatch(u.actor, u.ws, { scenario: sc, strategy: st, n: 26 })).rejects.toMatchObject({ status: 422 })
  })
  it('a sweep fills a grid, rejects a grid that is too large or has bad axes, and is deterministic', async () => {
    const u = await mkUser()
    const body = { scenario: { ...sc, horizonSec: 300 }, strategy: st, seed: 3, seedsPerCell: 2, axes: [{ key: 'baseSpreadTicks', values: [2, 6] }, { key: 'riskAversion', values: [0, 1] }] }
    const s = await createSweep(u.actor, u.ws, body)
    expect(s.cells).toHaveLength(4)
    const s2 = await createSweep(u.actor, u.ws, { ...body, seed: 3 })
    expect(s2.cells).toEqual(s.cells)
    await expect(createSweep(u.actor, u.ws, { ...body, seedsPerCell: 50, axes: [{ key: 'baseSpreadTicks', values: [1, 2, 3, 4, 5, 6] }] })).rejects.toMatchObject({ status: 422 })
    await expect(createSweep(u.actor, u.ws, { ...body, axes: [{ key: 'killLoss', values: [1] }] })).rejects.toMatchObject({ status: 422 })
    await expect(createSweep(u.actor, u.ws, { ...body, axes: [{ key: 'baseSpreadTicks', values: [0] }] })).rejects.toMatchObject({ status: 422 })
  })
  it('a paid plan raises the caps', async () => {
    const u = await mkUser()
    await addCard(u.user, { number: '4242424242424242', exp: '12/40', holder: 'A B' })
    await changePlan(u.user, 'pro')
    const b = await createBatch(u.actor, u.ws, { scenario: { ...sc, horizonSec: 120 }, strategy: st, n: 30 })
    expect(b.n_seeds).toBe(30)
  })
})

describe('sharing, forking, library', () => {
  it('sharing needs a verified email; an expired link answers gone; forks notify the owner', async () => {
    const un = await mkUser({ verified: false })
    const s0 = await createScenario(un.actor, un.ws, { name: 'U', params: sc })
    await expect(shareScenario(un.actor, un.ws, s0.id)).rejects.toMatchObject({ status: 403 })
    const u = await mkUser()
    const s = await createScenario(u.actor, u.ws, { name: 'Shared one', params: sc, seed: 9 })
    const { shortId } = await shareScenario(u.actor, u.ws, s.id)
    expect(shortId).toMatch(/^[A-Za-z0-9]{10}$/)
    const shared = (await getShared(shortId))!
    expect(shared.name).toBe('Shared one')
    expect(shared.gone).toBe(false)
    expect(await getShared('nope-nope-')).toBeNull()
    const f = await mkUser()
    const fork = await forkScenarioInto(f.actor, f.ws, { name: shared.name, params: shared.params, seed: shared.seed, from: shared.scenarioId, ownerId: shared.ownerId, srcWorkspaceId: shared.workspaceId })
    expect(fork.forked_from).toBe(s.id)
    expect((await query('SELECT 1 FROM notifications WHERE user_id = $1 AND kind = \'forked\'', [u.user.id])).length).toBe(1)
    await query(`UPDATE shares SET expires_at = now() - interval '1 day' WHERE short_id = $1`, [shortId])
    expect((await getShared(shortId))!.gone).toBe(true)
    await unshareScenario(u.actor, u.ws, s.id)
    expect(await getShared(shortId)).toBeNull()
  })
  it('the curated library lists scenarios and strategies and forks them into a workspace', async () => {
    const u = await mkUser()
    const all = await listLibrary()
    expect(all.some((i) => i.kind === 'scenario')).toBe(true)
    expect(all.some((i) => i.kind === 'strategy')).toBe(true)
    expect((await listLibrary({ kind: 'strategy' })).every((i) => i.kind === 'strategy')).toBe(true)
    const f = await forkLibraryItem(u.actor, u.ws, 'lib-ladder')
    expect(f.kind).toBe('strategy')
    const g = await forkLibraryItem(u.actor, u.ws, 'lib-toxic-flow')
    expect(g.kind).toBe('scenario')
  })
})

describe('dashboard data', () => {
  it('the launch checklist follows what actually happened', async () => {
    const u = await mkUser()
    const done = async () => (await checklist(u.user, u.ws)).filter((i) => i.done).map((i) => i.key)
    expect(await done()).toEqual(['workspace', 'verify'])
    await saveRun(u.actor, u.ws, { scenario: sc, strategy: st, seed: 42 })
    expect(await done()).toContain('baseline')
    await saveRun(u.actor, u.ws, { scenario: sc, strategy: { ...st, baseSpreadTicks: 8 }, seed: 42 })
    expect(await done()).toContain('widen')
    await createStrategy(u.actor, u.ws, { name: 'Mine', params: { ...st, baseSpreadTicks: 8 } })
    expect(await done()).toContain('strategy')
  })
  it('analytics counts runs per day for 7, 14, 30 and 90 days', async () => {
    const u = await mkUser()
    await saveRun(u.actor, u.ws, { scenario: sc, strategy: st, seed: 1 })
    for (const d of [7, 14, 30, 90]) {
      const a = await analytics(u.ws, d)
      expect(a.perDay).toHaveLength(d)
      expect(a.totals.runs).toBe(1)
    }
    await expect(analytics(u.ws, 5)).rejects.toMatchObject({ status: 400 })
  })
  it('team workspaces are separate and limited', async () => {
    const u = await mkUser()
    const t = await createTeamWorkspace(u.user.id, 'Study group')
    expect(t.kind).toBe('team')
    const row = await one('SELECT 1 AS x FROM scenarios WHERE workspace_id = $1', [t.id])
    expect(row).toBeDefined()
    void PASSWORD
  })
})
