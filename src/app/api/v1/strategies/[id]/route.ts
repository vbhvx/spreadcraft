import { route } from '@/server/api'
import { actorOf, apiWorkspace } from '@/server/apictx'
import { deleteStrategy, getStrategy } from '@/server/sims'

export const dynamic = 'force-dynamic'

export const GET = route<{ id: string }>(async (c) => {
  const { strategy, versions } = await getStrategy(await apiWorkspace(c), c.params.id)
  return { id: strategy.id, name: strategy.name, currentVersion: strategy.current_version, versions: versions.map((v) => ({ id: v.id, version: v.version, params: v.params, note: v.note })) }
}, { perm: 'read', name: 'strategies.get' })

export const DELETE = route<{ id: string }>(async (c) => {
  await deleteStrategy(actorOf(c), await apiWorkspace(c), c.params.id)
  return new Response(null, { status: 204 })
}, { perm: 'write', name: 'strategies.delete' })
