import { readJson, route } from '@/server/api'
import { actorOf, apiWorkspace } from '@/server/apictx'
import { createStrategy, listStrategies } from '@/server/sims'

export const dynamic = 'force-dynamic'

export const GET = route(async (c) => ({
  data: (await listStrategies(await apiWorkspace(c))).map((s) => ({ id: s.id, name: s.name, currentVersion: s.current_version, versionId: s.version_id, params: s.params, runs: s.runs })),
}), { perm: 'read', name: 'strategies.list' })

/** POST /api/v1/strategies { name, params, note? }: creates version 1. 422 invalid_params. */
export const POST = route(async (c) => {
  const b = (await readJson(c.req)) as { name?: unknown; params?: unknown; note?: unknown }
  const s = await createStrategy(actorOf(c), await apiWorkspace(c), { name: b.name, params: b.params, note: b.note })
  return { status: 201, body: { id: s.id, name: s.name, currentVersion: s.current_version, versionId: s.version_id, params: s.params } }
}, { perm: 'write', name: 'strategies.create' })
