import { readJson, route } from '@/server/api'
import { actorOf, apiWorkspace } from '@/server/apictx'
import { createScenario, listScenarios } from '@/server/sims'

export const dynamic = 'force-dynamic'

/** GET /api/v1/scenarios: scenarios in the workspace, newest first. */
export const GET = route(async (c) => {
  const ws = await apiWorkspace(c)
  return { data: (await listScenarios(ws)).map((s) => ({ id: s.id, name: s.name, seed: s.seed, visibility: s.visibility, version: s.version, engineVersion: s.engine_version, params: s.params, runs: s.runs, shortId: s.short_id, updatedAt: s.updated_at.toISOString() })) }
}, { perm: 'read', name: 'scenarios.list' })

/** POST /api/v1/scenarios { name, params, seed? }: 201, or 422 invalid_params. */
export const POST = route(async (c) => {
  const ws = await apiWorkspace(c)
  const b = (await readJson(c.req)) as { name?: unknown; params?: unknown; seed?: unknown }
  const s = await createScenario(actorOf(c), ws, { name: b.name, params: b.params, seed: b.seed })
  return { status: 201, body: { id: s.id, name: s.name, seed: s.seed, version: s.version, params: s.params } }
}, { perm: 'write', name: 'scenarios.create' })
