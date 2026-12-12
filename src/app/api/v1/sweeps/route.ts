import { sweepJson } from '@/server/apijson'
import { readJson, route } from '@/server/api'
import { actorOf, apiWorkspace } from '@/server/apictx'
import { createSweep, listSweeps } from '@/server/sims'

export const dynamic = 'force-dynamic'

export const GET = route(async (c) => ({ data: (await listSweeps(await apiWorkspace(c))).map(sweepJson) }), { perm: 'read', name: 'sweeps.list' })

/** POST /api/v1/sweeps { scenarioId, strategyId, seed, axes: [{ key, values }], seedsPerCell }: at most two axes of ten values. 422 grid_too_large. */
export const POST = route(async (c) => {
  const b = (await readJson(c.req)) as Record<string, unknown>
  return { status: 201, body: sweepJson(await createSweep(actorOf(c), await apiWorkspace(c), b)) }
}, { perm: 'run', limit: 'run', name: 'sweeps.create' })
