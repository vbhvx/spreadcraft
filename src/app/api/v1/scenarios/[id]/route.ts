import { readJson, route } from '@/server/api'
import { actorOf, apiWorkspace } from '@/server/apictx'
import { AppError } from '@/server/errors'
import { deleteScenario, getScenario, updateScenario } from '@/server/sims'

export const dynamic = 'force-dynamic'

export const GET = route<{ id: string }>(async (c) => {
  const s = await getScenario(await apiWorkspace(c), c.params.id)
  return { id: s.id, name: s.name, seed: s.seed, visibility: s.visibility, version: s.version, engineVersion: s.engine_version, params: s.params, shortId: s.short_id }
}, { perm: 'read', name: 'scenarios.get' })

/** PATCH with { version } for optimistic concurrency: 409 when the scenario moved on. */
export const PATCH = route<{ id: string }>(async (c) => {
  const b = (await readJson(c.req)) as { name?: unknown; params?: unknown; seed?: unknown; version?: unknown }
  if (!Number.isInteger(b.version)) throw new AppError('BAD_REQUEST', 'Send the version you last read.')
  const s = await updateScenario(actorOf(c), await apiWorkspace(c), c.params.id, { name: b.name, params: b.params, seed: b.seed, version: b.version as number })
  return { id: s.id, name: s.name, version: s.version, params: s.params, seed: s.seed }
}, { perm: 'write', name: 'scenarios.update' })

/** 204, or 409 in_use while saved runs refer to it. */
export const DELETE = route<{ id: string }>(async (c) => {
  await deleteScenario(actorOf(c), await apiWorkspace(c), c.params.id)
  return new Response(null, { status: 204 })
}, { perm: 'write', name: 'scenarios.delete' })
