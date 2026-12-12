import { route } from '@/server/api'
import { actorOf, apiWorkspace } from '@/server/apictx'
import { forkScenario } from '@/server/sims'

export const dynamic = 'force-dynamic'

/** POST /api/v1/scenarios/{id}/fork: a copy inside the same workspace. 201. */
export const POST = route<{ id: string }>(async (c) => {
  const s = await forkScenario(actorOf(c), await apiWorkspace(c), c.params.id)
  return { status: 201, body: { id: s.id, name: s.name, forkedFrom: s.forked_from } }
}, { perm: 'write', name: 'scenarios.fork' })
