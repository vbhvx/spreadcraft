import { readJson, route } from '@/server/api'
import { actorOf, apiWorkspace } from '@/server/apictx'
import { addStrategyVersion } from '@/server/sims'

export const dynamic = 'force-dynamic'

/** POST /api/v1/strategies/{id}/versions { params, note? }: strategy versions are immutable, so a change is always a new version. */
export const POST = route<{ id: string }>(async (c) => {
  const b = (await readJson(c.req)) as { params?: unknown; note?: unknown }
  const s = await addStrategyVersion(actorOf(c), await apiWorkspace(c), c.params.id, { params: b.params, note: b.note })
  return { status: 201, body: { id: s.id, currentVersion: s.current_version, versionId: s.version_id, params: s.params } }
}, { perm: 'write', name: 'strategies.version' })
