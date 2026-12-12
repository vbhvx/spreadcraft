import { route } from '@/server/api'
import { apiWorkspace } from '@/server/apictx'
import { getBatch } from '@/server/sims'
import { batchJson } from '@/server/apijson'

export const dynamic = 'force-dynamic'

export const GET = route<{ id: string }>(async (c) => {
  const b = await getBatch(await apiWorkspace(c), c.params.id)
  return { ...batchJson(b), histogram: b.aggregate.dist.histogram, pnlBySeed: b.aggregate.pnlBySeed }
}, { perm: 'read', name: 'batches.get' })
