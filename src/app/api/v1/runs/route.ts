import { runJson } from '@/server/apijson'
import { readJson, route } from '@/server/api'
import { actorOf, apiWorkspace, iso } from '@/server/apictx'
import { listRuns, saveRun } from '@/server/sims'

export const dynamic = 'force-dynamic'

export const GET = route(async (c) => {
  const rows = await listRuns(await apiWorkspace(c), { limit: Number(c.url.searchParams.get('limit') ?? 50) || 50, before: c.url.searchParams.get('before') ? new Date(c.url.searchParams.get('before')!) : undefined })
  return { data: rows.map(runJson), next_before: rows.length ? iso(rows[rows.length - 1]!.created_at) : null }
}, { perm: 'read', name: 'runs.list' })

/**
 * POST /api/v1/runs { scenarioId, strategyVersionId | strategyId, seed? } (or inline scenario and strategy parameters).
 * 201 with the stored run; 200 when the same scenario, strategy, seed and engine version already ran (nothing is charged twice).
 * 402 quota_exceeded, 422 invalid_params. Runs finish inside the request, so there is no queued state in this build.
 */
export const POST = route(async (c) => {
  const b = (await readJson(c.req)) as Record<string, unknown>
  const { run, cached } = await saveRun(actorOf(c), await apiWorkspace(c), b)
  return { status: cached ? 200 : 201, body: { ...runJson(run), cached } }
}, { perm: 'run', limit: 'run', name: 'runs.create' })
