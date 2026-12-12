import { route } from '@/server/api'
import { apiWorkspace } from '@/server/apictx'
import { getUsage } from '@/server/sims'

export const dynamic = 'force-dynamic'

export const GET = route(async (c) => {
  const u = await getUsage(await apiWorkspace(c))
  return { period: u.period, plan: u.plan.id, runs: { used: u.runs, limit: u.plan.runsPerMonth }, batchSeeds: { used: u.batchSeeds, limit: u.plan.batchSeedsPerMonth }, computeMs: u.computeMs }
}, { perm: 'read', name: 'usage.get' })
