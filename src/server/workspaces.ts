import { z } from 'zod'
import { audit, userScope } from './audit'
import { getSubscription } from './billing'
import { ulid } from './crypto'
import { one, query, tx } from './db'
import type { Tx } from './db'
import { AppError } from './errors'
import { notify } from './notifications'
import { paramsHash } from './hashing'
import { ENGINE_VERSION, SCENARIO_PRESETS, STRATEGY_PRESETS } from '@/engine'
import { slugify } from '@/lib/canon'
import { PLANS, WS_RANK } from '@/lib/plans'
import type { WsRole } from '@/lib/plans'

/** Everything in the app is scoped to one workspace. A non-member gets a 404, the same as a workspace that does not exist. */
export interface WorkspaceRow { id: string; name: string; slug: string; kind: 'personal' | 'team'; owner_id: string; default_bankroll: number; default_seed: number; created_at: Date; role: WsRole; members: number }

const nameSchema = z.string().trim().min(2, 'Name the workspace (2 to 80 characters).').max(80)

async function uniqueSlug(t: Pick<Tx, 'one'>, base0: string): Promise<string> {
  const base = slugify(base0, 36)
  const root = base.length >= 2 ? base : 'workspace'
  for (let i = 0; i < 30; i++) {
    const s = i === 0 ? root : `${root}-${Math.random().toString(36).slice(2, 6)}`
    if (!(await t.one('SELECT 1 AS x FROM workspaces WHERE slug = $1', [s]))) return s
  }
  return `${root}-${Date.now().toString(36)}`
}

const SELECT = `SELECT w.id, w.name, w.slug, w.kind, w.owner_id, w.default_bankroll, w.default_seed::int AS default_seed, w.created_at, m.role,
  (SELECT count(*)::int FROM workspace_members x WHERE x.workspace_id = w.id) AS members
  FROM workspaces w JOIN workspace_members m ON m.workspace_id = w.id AND m.user_id = $1`

export const listWorkspaces = (userId: string) => query<WorkspaceRow>(`${SELECT} ORDER BY (w.kind = 'personal') DESC, w.created_at`, [userId])

export async function getWorkspace(slug: string, userId: string): Promise<WorkspaceRow | null> {
  return (await one<WorkspaceRow>(`${SELECT} WHERE w.slug = $2`, [userId, slug])) ?? null
}

/** The workspace a member opens by default: their personal one. */
export async function homeWorkspace(userId: string): Promise<WorkspaceRow | null> {
  return (await listWorkspaces(userId))[0] ?? null
}

export function requireRole(w: WorkspaceRow, min: WsRole, what = 'do that'): void {
  if (WS_RANK[w.role] < WS_RANK[min]) throw new AppError('FORBIDDEN', `Your role in this workspace is ${w.role}. Only ${min}s and above can ${what}.`)
}

/** The sample scenario and strategy every new workspace starts with. */
export async function seedSamples(t: Pick<Tx, 'rows'>, workspaceId: string, userId: string, bankroll = 1000): Promise<void> {
  const params = { ...SCENARIO_PRESETS.baseline!, title: 'Sample: informed traders about', bankroll }
  await t.rows(
    `INSERT INTO scenarios(id, workspace_id, name, params, params_hash, engine_version, seed, is_sample, created_by) VALUES ($1,$2,$3,$4::jsonb,$5,$6,42,true,$7)`,
    [`scn_${ulid()}`, workspaceId, 'Sample: informed traders about', JSON.stringify(params), paramsHash(params), ENGINE_VERSION, userId],
  )
  const sid = `str_${ulid()}`
  const sp = STRATEGY_PRESETS.baseline!
  await t.rows(`INSERT INTO strategies(id, workspace_id, name, is_sample, created_by) VALUES ($1,$2,'Sample: baseline maker',true,$3)`, [sid, workspaceId, userId])
  await t.rows(`INSERT INTO strategy_versions(id, strategy_id, version, params, params_hash, note) VALUES ($1,$2,1,$3::jsonb,$4,'Tight two-tick spread, low risk aversion')`, [`sv_${ulid()}`, sid, JSON.stringify(sp), paramsHash(sp)])
}

export async function createPersonalWorkspaceTx(t: Tx, user: { id: string; name: string; handle: string }): Promise<void> {
  const name = `${user.name.trim() || user.handle}'s workspace`.slice(0, 80)
  const w = (await t.one<{ id: string }>(`INSERT INTO workspaces(name, slug, kind, owner_id) VALUES ($1,$2,'personal',$3) RETURNING id`, [name, await uniqueSlug(t, user.handle), user.id]))!
  await t.rows(`INSERT INTO workspace_members(workspace_id, user_id, role) VALUES ($1,$2,'owner')`, [w.id, user.id])
  await seedSamples(t, w.id, user.id)
}

/** Onboarding step 3: name, starting simulated bankroll and default seed for the person's own workspace. */
export async function configurePersonalWorkspace(userId: string, input: { name: string; bankroll: number; seed: number }): Promise<WorkspaceRow> {
  const n = nameSchema.safeParse(input.name)
  if (!n.success) throw new AppError('BAD_REQUEST', n.error.issues[0]!.message)
  if (!Number.isInteger(input.bankroll) || input.bankroll < 10 || input.bankroll > 1_000_000) throw new AppError('BAD_REQUEST', 'The starting bankroll is a whole number from 10 to 1,000,000 simulated dollars.')
  if (!Number.isInteger(input.seed) || input.seed < 0 || input.seed > 2_147_483_647) throw new AppError('BAD_REQUEST', 'The default seed is a whole number from 0 to 2,147,483,647.')
  await query(`UPDATE workspaces SET name = $2, default_bankroll = $3, default_seed = $4 WHERE owner_id = $1 AND kind = 'personal'`, [userId, n.data, input.bankroll, input.seed])
  return (await listWorkspaces(userId)).find((w) => w.kind === 'personal')!
}

export async function updateWorkspace(actorId: string, slug: string, input: { name: string; bankroll: number; seed: number }): Promise<void> {
  const w = await getWorkspace(slug, actorId)
  if (!w) throw new AppError('NOT_FOUND', 'Workspace not found.')
  requireRole(w, 'admin', 'change workspace settings')
  const n = nameSchema.safeParse(input.name)
  if (!n.success) throw new AppError('BAD_REQUEST', n.error.issues[0]!.message)
  if (!Number.isInteger(input.bankroll) || input.bankroll < 10 || input.bankroll > 1_000_000) throw new AppError('BAD_REQUEST', 'The starting bankroll is a whole number from 10 to 1,000,000 simulated dollars.')
  if (!Number.isInteger(input.seed) || input.seed < 0 || input.seed > 2_147_483_647) throw new AppError('BAD_REQUEST', 'The default seed is a whole number from 0 to 2,147,483,647.')
  await query('UPDATE workspaces SET name = $2, default_bankroll = $3, default_seed = $4 WHERE id = $1', [w.id, n.data, input.bankroll, input.seed])
}

export const MAX_TEAM_WORKSPACES = 3

export async function createTeamWorkspace(userId: string, name: string): Promise<WorkspaceRow> {
  const n = nameSchema.safeParse(name)
  if (!n.success) throw new AppError('BAD_REQUEST', n.error.issues[0]!.message)
  const have = (await one<{ n: number }>(`SELECT count(*)::int AS n FROM workspaces WHERE owner_id = $1 AND kind = 'team'`, [userId]))!.n
  if (have >= MAX_TEAM_WORKSPACES) throw new AppError('QUOTA_EXCEEDED', `An account owns at most ${MAX_TEAM_WORKSPACES} team workspaces.`)
  const slug = await tx(async (t) => {
    const s = await uniqueSlug(t, n.data)
    const w = (await t.one<{ id: string }>(`INSERT INTO workspaces(name, slug, kind, owner_id) VALUES ($1,$2,'team',$3) RETURNING id`, [n.data, s, userId]))!
    await t.rows(`INSERT INTO workspace_members(workspace_id, user_id, role) VALUES ($1,$2,'owner')`, [w.id, userId])
    await seedSamples(t, w.id, userId)
    return s
  })
  await audit({ scope: userScope(userId), actorType: 'user', actorId: userId, actorLabel: 'member', action: 'workspace.create', target: slug })
  return (await getWorkspace(slug, userId))!
}

export const listMembers = (workspaceId: string) => query<{ user_id: string; handle: string; name: string; email: string; role: WsRole; created_at: Date }>(
  `SELECT m.user_id, u.handle, u.name, u.email, m.role, m.created_at FROM workspace_members m JOIN users u ON u.id = m.user_id WHERE m.workspace_id = $1 ORDER BY (m.role = 'owner') DESC, u.handle`, [workspaceId])

/** Add an existing person by email. They are notified and can leave at any time. */
export async function addMember(actorId: string, slug: string, email: string, role: WsRole = 'member'): Promise<void> {
  const w = await getWorkspace(slug, actorId)
  if (!w) throw new AppError('NOT_FOUND', 'Workspace not found.')
  requireRole(w, 'admin', 'add people')
  if (!['member', 'viewer', 'admin'].includes(role)) throw new AppError('BAD_REQUEST', 'Choose viewer, member or admin.')
  const cap = PLANS[(await getSubscription(w.owner_id)).plan].members
  if (w.members >= cap) throw new AppError('QUOTA_EXCEEDED', `This workspace is at its limit of ${cap} people on the owner's plan.`)
  const u = await one<{ id: string }>(`SELECT id FROM users WHERE email = $1 AND status = 'active' AND NOT is_system`, [email.trim().toLowerCase()])
  if (!u) throw new AppError('NOT_FOUND', 'No active account has that email. They need to sign up first.')
  const ins = await query('INSERT INTO workspace_members(workspace_id, user_id, role) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING user_id', [w.id, u.id, role])
  if (!ins.length) throw new AppError('CONFLICT', 'They are already in this workspace.')
  await notify(u.id, 'product', `You were added to ${w.name}`, `Your role is ${role}.`, `/w/${w.slug}/dashboard`, undefined, w.id)
  await audit({ scope: `w:${w.id}`, actorType: 'user', actorId, actorLabel: 'member', action: 'member.add', target: email, metadata: { role } })
}

export async function removeMember(actorId: string, slug: string, userId: string): Promise<void> {
  const w = await getWorkspace(slug, actorId)
  if (!w) throw new AppError('NOT_FOUND', 'Workspace not found.')
  if (userId !== actorId) requireRole(w, 'admin', 'remove people')
  if (userId === w.owner_id) throw new AppError('CONFLICT', 'The owner cannot be removed. Delete the workspace instead.')
  const target = await one<{ role: WsRole }>('SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2', [w.id, userId])
  if (!target) throw new AppError('NOT_FOUND', 'That person is not in the workspace.')
  if (target.role === 'admin' && w.role !== 'owner' && userId !== actorId) throw new AppError('FORBIDDEN', 'Only the owner removes admins.')
  await query('DELETE FROM workspace_members WHERE workspace_id = $1 AND user_id = $2', [w.id, userId])
  await audit({ scope: `w:${w.id}`, actorType: 'user', actorId, actorLabel: 'member', action: 'member.remove', target: userId })
}

export async function setMemberRole(actorId: string, slug: string, userId: string, role: WsRole): Promise<void> {
  const w = await getWorkspace(slug, actorId)
  if (!w) throw new AppError('NOT_FOUND', 'Workspace not found.')
  requireRole(w, 'owner', 'change roles')
  if (userId === w.owner_id || !['admin', 'member', 'viewer'].includes(role)) throw new AppError('BAD_REQUEST', 'The owner keeps the owner role; others are admin, member or viewer.')
  if (!(await query('UPDATE workspace_members SET role = $3 WHERE workspace_id = $1 AND user_id = $2 RETURNING user_id', [w.id, userId, role])).length) throw new AppError('NOT_FOUND', 'That person is not in the workspace.')
  await audit({ scope: `w:${w.id}`, actorType: 'user', actorId, actorLabel: 'member', action: 'member.role', target: userId, metadata: { role } })
}

export async function deleteWorkspace(actorId: string, slug: string): Promise<void> {
  const w = await getWorkspace(slug, actorId)
  if (!w) throw new AppError('NOT_FOUND', 'Workspace not found.')
  requireRole(w, 'owner', 'delete a workspace')
  if (w.kind === 'personal') throw new AppError('CONFLICT', 'Your personal workspace goes away with your account.')
  await query('DELETE FROM workspaces WHERE id = $1', [w.id])
  await query('DELETE FROM audit_log WHERE scope = $1', [`w:${w.id}`])
}
