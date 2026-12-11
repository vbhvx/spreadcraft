import { audit, searchAudit, userScope } from './audit'
import { one, query } from './db'
import { AppError } from './errors'
import { configurePersonalWorkspace } from './workspaces'
import type { WorkspaceRow } from './workspaces'
import { listRuns, listScenarios, listStrategies, getUsage } from './sims'
import type { UserRow } from './identity'
import { updateProfile, ROLE_TITLES } from './identity'

export interface ChecklistItem { key: string; title: string; done: boolean; href: string; hint: string }

/** The launch checklist is derived from what actually exists, so it cannot drift from the data. */
export async function checklist(user: UserRow, ws: WorkspaceRow): Promise<ChecklistItem[]> {
  const base = `/w/${ws.slug}`
  const r = (await one<{ baseline: boolean; widen: boolean; compare: boolean; strat: boolean; key: boolean }>(
    `SELECT
       EXISTS (SELECT 1 FROM runs r WHERE r.workspace_id = $1 AND r.created_by = $2 AND (r.strategy_params->>'baseSpreadTicks')::int <= 3) AS baseline,
       EXISTS (SELECT 1 FROM runs a JOIN runs b ON b.workspace_id = a.workspace_id AND b.scenario_params = a.scenario_params AND b.seed = a.seed AND b.created_at > a.created_at
                WHERE a.workspace_id = $1 AND a.created_by = $2 AND (b.strategy_params->>'baseSpreadTicks')::int > (a.strategy_params->>'baseSpreadTicks')::int) AS widen,
       EXISTS (SELECT 1 FROM user_events e WHERE e.user_id = $2 AND e.workspace_id = $1 AND e.kind = 'compare') AS compare,
       EXISTS (SELECT 1 FROM strategies s WHERE s.workspace_id = $1 AND s.created_by = $2 AND NOT s.is_sample) AS strat,
       EXISTS (SELECT 1 FROM api_keys k WHERE k.workspace_id = $1 AND k.user_id = $2 AND k.revoked_at IS NULL) AS key`, [ws.id, user.id]))!
  return [
    { key: 'workspace', title: 'Set up your workspace', done: user.onboarding_step >= 4 || user.onboarding_done, href: `${base}/members`, hint: 'Name, starting bankroll and default seed.' },
    { key: 'verify', title: 'Verify your email', done: !!user.email_verified_at, href: '/dev/mail', hint: 'Needed for API keys and public sharing.' },
    { key: 'baseline', title: 'Run the baseline market maker and see it lose to informed traders', done: r.baseline, href: `${base}/simulator`, hint: 'Open the simulator and press Run with the sample scenario and strategy.' },
    { key: 'widen', title: 'Widen the spread and rerun with the same seed', done: r.widen, href: `${base}/simulator`, hint: 'Change the base spread, then save both runs.' },
    { key: 'compare', title: 'Compare the two runs', done: r.compare, href: `${base}/compare`, hint: 'Pick both saved runs in Compare.' },
    { key: 'strategy', title: 'Save a strategy', done: r.strat, href: `${base}/strategies`, hint: 'Create a strategy from your wider settings.' },
    { key: 'apikey', title: 'Create an API key', done: r.key, href: '/settings/security', hint: 'Needs a verified email.' },
  ]
}

export async function recordEvent(userId: string, workspaceId: string, kind: string, ref = ''): Promise<void> {
  await query('INSERT INTO user_events(user_id, workspace_id, kind, ref) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING', [userId, workspaceId, kind, ref])
}

export async function dashboardData(user: UserRow, ws: WorkspaceRow) {
  const [runs, scenarios, strategies, usage, items, activity] = await Promise.all([
    listRuns(ws, { limit: 6 }), listScenarios(ws), listStrategies(ws), getUsage(ws), checklist(user, ws), searchAudit(`w:${ws.id}`, { limit: 6 }),
  ])
  return { runs, scenarios: scenarios.slice(0, 5), strategies: strategies.slice(0, 5), scenarioCount: scenarios.length, strategyCount: strategies.length, usage, checklist: items, activity }
}

export interface AnalyticsData { days: number; perDay: Array<{ day: string; runs: number; batches: number; computeMs: number }>; totals: { runs: number; batches: number; sweeps: number; computeMs: number; avgPnl: number }; usage: Awaited<ReturnType<typeof getUsage>> }
export async function analytics(ws: WorkspaceRow, days: number): Promise<AnalyticsData> {
  if (![7, 14, 30, 90].includes(days)) throw new AppError('BAD_REQUEST', 'Choose 7, 14, 30 or 90 days.')
  const rows = await query<{ day: string; runs: number; batches: number; compute_ms: number }>(
    `WITH d AS (SELECT generate_series((now() AT TIME ZONE 'UTC')::date - ($2::int - 1), (now() AT TIME ZONE 'UTC')::date, interval '1 day')::date AS day)
     SELECT to_char(d.day, 'YYYY-MM-DD') AS day,
       (SELECT count(*)::int FROM runs r WHERE r.workspace_id = $1 AND (r.created_at AT TIME ZONE 'UTC')::date = d.day) AS runs,
       (SELECT count(*)::int FROM batches b WHERE b.workspace_id = $1 AND (b.created_at AT TIME ZONE 'UTC')::date = d.day) + (SELECT count(*)::int FROM sweeps s WHERE s.workspace_id = $1 AND (s.created_at AT TIME ZONE 'UTC')::date = d.day) AS batches,
       (SELECT COALESCE(sum(r.compute_ms),0)::int FROM runs r WHERE r.workspace_id = $1 AND (r.created_at AT TIME ZONE 'UTC')::date = d.day)
         + (SELECT COALESCE(sum(b.compute_ms),0)::int FROM batches b WHERE b.workspace_id = $1 AND (b.created_at AT TIME ZONE 'UTC')::date = d.day)
         + (SELECT COALESCE(sum(s.compute_ms),0)::int FROM sweeps s WHERE s.workspace_id = $1 AND (s.created_at AT TIME ZONE 'UTC')::date = d.day) AS compute_ms
     FROM d ORDER BY d.day`, [ws.id, days])
  const since = `now() - ($2::int * interval '1 day')`
  const t = (await one<{ runs: number; batches: number; sweeps: number; compute_ms: number; avg_pnl: number | null }>(
    `SELECT (SELECT count(*)::int FROM runs WHERE workspace_id = $1 AND created_at >= ${since}) AS runs,
            (SELECT count(*)::int FROM batches WHERE workspace_id = $1 AND created_at >= ${since}) AS batches,
            (SELECT count(*)::int FROM sweeps WHERE workspace_id = $1 AND created_at >= ${since}) AS sweeps,
            (SELECT COALESCE(sum(compute_ms),0)::int FROM runs WHERE workspace_id = $1 AND created_at >= ${since}) + (SELECT COALESCE(sum(compute_ms),0)::int FROM batches WHERE workspace_id = $1 AND created_at >= ${since}) + (SELECT COALESCE(sum(compute_ms),0)::int FROM sweeps WHERE workspace_id = $1 AND created_at >= ${since}) AS compute_ms,
            (SELECT avg((summary->'pnl'->>'total')::float8) FROM runs WHERE workspace_id = $1 AND created_at >= ${since}) AS avg_pnl`, [ws.id, days]))!
  return { days, perDay: rows.map((r) => ({ day: r.day, runs: r.runs, batches: r.batches, computeMs: r.compute_ms })), totals: { runs: t.runs, batches: t.batches, sweeps: t.sweeps, computeMs: t.compute_ms, avgPnl: t.avg_pnl ?? 0 }, usage: await getUsage(ws) }
}

// -------------------------------------------------------------------------------------------------------------- onboarding

export async function saveOnboardingProfile(user: UserRow, p: { name: string; org: string; role: string }): Promise<void> {
  if (!(ROLE_TITLES as readonly string[]).includes(p.role)) throw new AppError('BAD_REQUEST', 'Choose student, educator, developer or researcher.')
  await updateProfile(user.id, { name: p.name, org_name: p.org, role_title: p.role as UserRow['role_title'] })
  await query('UPDATE users SET onboarding_step = GREATEST(onboarding_step, 2) WHERE id = $1', [user.id])
}

export async function saveOnboardingPreferences(user: UserRow, p: { theme: string; risk: string; runFinished: boolean; forked: boolean; product: boolean }): Promise<void> {
  if (!['system', 'light', 'dark'].includes(p.theme)) throw new AppError('BAD_REQUEST', 'Choose a theme.')
  if (!['cautious', 'balanced', 'aggressive'].includes(p.risk)) throw new AppError('BAD_REQUEST', 'Choose a default risk profile.')
  await updateProfile(user.id, { theme: p.theme as UserRow['theme'], default_risk: p.risk as UserRow['default_risk'], notif_prefs: { run_finished: p.runFinished, forked: p.forked, product: p.product } })
  await query('UPDATE users SET onboarding_step = GREATEST(onboarding_step, 3) WHERE id = $1', [user.id])
}

export async function saveOnboardingConfig(user: UserRow, p: { name: string; bankroll: number; seed: number }): Promise<void> {
  await configurePersonalWorkspace(user.id, p)
  await query('UPDATE users SET onboarding_step = GREATEST(onboarding_step, 4) WHERE id = $1', [user.id])
}

export async function finishOnboarding(user: UserRow): Promise<void> {
  const fresh = (await one<{ onboarding_step: number }>('SELECT onboarding_step FROM users WHERE id = $1', [user.id]))!
  if (fresh.onboarding_step < 4) throw new AppError('CONFLICT', 'Finish the earlier steps first.')
  await query('UPDATE users SET onboarding_done = true WHERE id = $1', [user.id])
  await audit({ scope: userScope(user.id), actorType: 'user', actorId: user.id, actorLabel: user.handle, action: 'onboarding.finish' })
}
