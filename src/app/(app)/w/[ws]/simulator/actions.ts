'use server'
import { AppError } from '@/server/errors'
import { requireViewer, requestContext } from '@/server/session'
import { getWorkspace } from '@/server/workspaces'
import { addStrategyVersion, createBatch, createScenario, createStrategy, createSweep, forkScenarioInto, getShared, saveRun, shareScenario, updateScenario, getStrategy, getScenario } from '@/server/sims'
import type { Actor } from '@/server/sims'
import type { Res, SimInputs, SweepAxisInput } from '@/components/sim/types'
import type { Scenario, Strategy } from '@/engine'
import { homeWorkspace } from '@/server/workspaces'
import { recordEvent } from '@/server/dashboard'

async function ctxFor<T extends object>(slug: string, f: (a: Actor, ws: NonNullable<Awaited<ReturnType<typeof getWorkspace>>>) => Promise<T>): Promise<Res<T>> {
  try {
    const v = await requireViewer()
    const ws = await getWorkspace(slug, v.user.id)
    if (!ws) return { error: 'Workspace not found.' }
    const { ip } = await requestContext()
    return { ok: true, ...(await f({ user: v.user, ip, via: 'session' }, ws)) }
  } catch (e) {
    if (e instanceof AppError) return { error: e.message }
    if (typeof e === 'object' && e && 'digest' in e && String((e as { digest: unknown }).digest).startsWith('NEXT_')) throw e
    console.error(JSON.stringify({ level: 'error', msg: (e as Error)?.message }))
    return { error: 'Something went wrong on our side. Try again.' }
  }
}

export async function saveRunAction(slug: string, i: SimInputs): Promise<Res<{ id: string; cached: boolean }>> {
  return ctxFor(slug, async (a, ws) => {
    const { run, cached } = await saveRun(a, ws, { scenarioId: i.scenarioId, strategyId: i.strategyId, scenario: i.scenario, strategy: i.strategy, seed: i.seed })
    return { id: run.id, cached }
  })
}

export async function saveScenarioAction(slug: string, i: { name: string; scenario: Scenario; seed: number; id?: string; version?: number }): Promise<Res<{ id: string; version: number }>> {
  return ctxFor(slug, async (a, ws) => {
    const cur = i.id ? await getScenario(ws, i.id).catch(() => null) : null
    const s = cur ? await updateScenario(a, ws, cur.id, { name: i.name, params: i.scenario, seed: i.seed, version: i.version ?? cur.version }) : await createScenario(a, ws, { name: i.name, params: i.scenario, seed: i.seed })
    return { id: s.id, version: s.version }
  })
}

export async function saveStrategyAction(slug: string, i: { name: string; strategy: Strategy; id?: string; note?: string }): Promise<Res<{ id: string; version: number }>> {
  return ctxFor(slug, async (a, ws) => {
    if (i.id) {
      const cur = await getStrategy(ws, i.id).catch(() => null)
      if (cur) { const s = await addStrategyVersion(a, ws, i.id, { params: i.strategy, note: i.note }); return { id: s.id, version: s.current_version } }
    }
    const s = await createStrategy(a, ws, { name: i.name, params: i.strategy, note: i.note })
    return { id: s.id, version: s.current_version }
  })
}

export async function shareAction(slug: string, scenarioId: string): Promise<Res<{ shortId: string }>> {
  return ctxFor(slug, async (a, ws) => shareScenario(a, ws, scenarioId))
}

export async function saveBatchAction(slug: string, i: SimInputs & { n: number }): Promise<Res<{ id: string }>> {
  return ctxFor(slug, async (a, ws) => ({ id: (await createBatch(a, ws, { scenarioId: i.scenarioId, strategyId: i.strategyId, scenario: i.scenario, strategy: i.strategy, seed: i.seed, n: i.n })).id }))
}

export async function saveSweepAction(slug: string, i: SimInputs & { axes: SweepAxisInput[]; seedsPerCell: number }): Promise<Res<{ id: string }>> {
  return ctxFor(slug, async (a, ws) => ({ id: (await createSweep(a, ws, { scenarioId: i.scenarioId, strategyId: i.strategyId, scenario: i.scenario, strategy: i.strategy, seed: i.seed, axes: i.axes, seedsPerCell: i.seedsPerCell })).id }))
}

/** Fork a shared scenario into the signed-in person's own workspace. */
export async function forkSharedAction(shortId: string): Promise<Res<{ href: string }>> {
  try {
    const v = await requireViewer()
    const ws = await homeWorkspace(v.user.id)
    const sh = await getShared(shortId)
    if (!ws || !sh || sh.gone) return { error: 'This shared scenario is not available.' }
    const { ip } = await requestContext()
    const s = await forkScenarioInto({ user: v.user, ip, via: 'session' }, ws, { name: sh.name, params: sh.params, seed: sh.seed, from: sh.scenarioId, ownerId: sh.ownerId, srcWorkspaceId: sh.workspaceId })
    await recordEvent(v.user.id, ws.id, 'fork', s.id)
    return { ok: true, href: `/w/${ws.slug}/simulator?scenario=${s.id}` }
  } catch (e) {
    if (e instanceof AppError) return { error: e.message }
    if (typeof e === 'object' && e && 'digest' in e) throw e
    return { error: 'Something went wrong on our side. Try again.' }
  }
}
