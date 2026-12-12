import { route } from '@/server/api'
import { apiWorkspace } from '@/server/apictx'
import { COLS } from '@/engine'
import { getRun, replayRun } from '@/server/sims'

export const dynamic = 'force-dynamic'

/** GET /api/v1/runs/{id}/log?from=&limit=: the event log, regenerated from the stored inputs and checked against the stored hash. Rows: t_ms, kind, side, price, size, order id, agent, aux. */
export const GET = route<{ id: string }>(async (c) => {
  const run = await getRun(await apiWorkspace(c), c.params.id)
  const { result, matches } = replayRun(run)
  const from = Math.max(0, Number(c.url.searchParams.get('from') ?? 0) || 0)
  const limit = Math.min(5000, Math.max(1, Number(c.url.searchParams.get('limit') ?? 1000) || 1000))
  const n = result.events.length / COLS
  const rows: number[][] = []
  for (let i = from; i < Math.min(n, from + limit); i++) rows.push(result.events.slice(i * COLS, (i + 1) * COLS))
  return { runId: run.id, hash: run.hash, hashMatches: matches, total: n, from, columns: ['t_ms', 'kind', 'side', 'price', 'size', 'order_id', 'agent', 'aux'], rows }
}, { perm: 'read', name: 'runs.log' })
