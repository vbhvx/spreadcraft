import { batchJson } from '@/server/apijson'
import { readJson, route } from '@/server/api'
import { actorOf, apiWorkspace } from '@/server/apictx'
import { createBatch, listBatches } from '@/server/sims'

export const dynamic = 'force-dynamic'

export const GET = route(async (c) => ({ data: (await listBatches(await apiWorkspace(c))).map(batchJson) }), { perm: 'read', name: 'batches.list' })

/** POST /api/v1/batches { scenarioId, strategyId, seed, n }: runs seeds seed..seed+n-1 and returns the P&L distribution. n is capped by the plan. */
export const POST = route(async (c) => {
  const b = (await readJson(c.req)) as Record<string, unknown>
  return { status: 201, body: batchJson(await createBatch(actorOf(c), await apiWorkspace(c), b)) }
}, { perm: 'run', limit: 'run', name: 'batches.create' })
