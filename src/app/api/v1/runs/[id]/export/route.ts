import { route } from '@/server/api'
import { apiWorkspace } from '@/server/apictx'
import { eventsCsv, getRun, replayRun } from '@/server/sims'

export const dynamic = 'force-dynamic'

/** GET /api/v1/runs/{id}/export: the event log as CSV. */
export const GET = route<{ id: string }>(async (c) => {
  const run = await getRun(await apiWorkspace(c), c.params.id)
  const { result } = replayRun(run)
  return new Response(eventsCsv(result.events), { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${run.id}.csv"`, 'cache-control': 'no-store' } })
}, { perm: 'read', name: 'runs.export' })
