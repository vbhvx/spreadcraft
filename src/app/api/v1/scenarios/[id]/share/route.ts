import { readJson, route } from '@/server/api'
import { actorOf, apiWorkspace } from '@/server/apictx'
import { shareScenario, unshareScenario } from '@/server/sims'

export const dynamic = 'force-dynamic'

/** POST /api/v1/scenarios/{id}/share { expiresInDays? }: 201 { shortId }. Needs a verified email; browser sessions only. */
export const POST = route<{ id: string }>(async (c) => {
  const b = (await readJson(c.req)) as { expiresInDays?: number }
  const r = await shareScenario(actorOf(c), await apiWorkspace(c), c.params.id, b.expiresInDays)
  return { status: 201, body: { shortId: r.shortId, url: `/s/${r.shortId}` } }
}, { perm: 'member', name: 'scenarios.share' })

export const DELETE = route<{ id: string }>(async (c) => {
  await unshareScenario(actorOf(c), await apiWorkspace(c), c.params.id)
  return new Response(null, { status: 204 })
}, { perm: 'member', name: 'scenarios.unshare' })
