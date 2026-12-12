import { route } from '@/server/api'
import { actorOf, apiWorkspace } from '@/server/apictx'
import { deleteRun, getRun } from '@/server/sims'
import { runJson } from '@/server/apijson'

export const dynamic = 'force-dynamic'

export const GET = route<{ id: string }>(async (c) => {
  const r = await getRun(await apiWorkspace(c), c.params.id)
  return { ...runJson(r), scenarioParams: r.scenario_params, strategyParams: r.strategy_params, series: r.series }
}, { perm: 'read', name: 'runs.get' })

export const DELETE = route<{ id: string }>(async (c) => {
  await deleteRun(actorOf(c), await apiWorkspace(c), c.params.id)
  return new Response(null, { status: 204 })
}, { perm: 'write', name: 'runs.delete' })
