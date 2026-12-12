import { route } from '@/server/api'
import { apiWorkspace } from '@/server/apictx'
import { getSweep } from '@/server/sims'
import { sweepJson } from '@/server/apijson'

export const dynamic = 'force-dynamic'

export const GET = route<{ id: string }>(async (c) => {
  const s = await getSweep(await apiWorkspace(c), c.params.id)
  return { ...sweepJson(s), cells: s.cells }
}, { perm: 'read', name: 'sweeps.get' })
