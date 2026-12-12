'use server'
import { revalidatePath } from 'next/cache'
import { asViewer, str } from '@/app/_lib'
import { AppError } from '@/server/errors'
import { getWorkspace, addMember, removeMember, setMemberRole, updateWorkspace, createTeamWorkspace, deleteWorkspace } from '@/server/workspaces'
import type { WorkspaceRow } from '@/server/workspaces'
import {
  addStrategyVersion, createScenario, createStrategy, deleteRun, deleteScenario, deleteStrategy, forkLibraryItem, forkScenario, shareScenario, unshareScenario, updateScenario,
} from '@/server/sims'
import type { Actor } from '@/server/sims'
import { confirmPassword } from '@/server/identity'
import type { FormState } from '@/components/ui/form'
import type { WsRole } from '@/lib/plans'

type V = Parameters<Parameters<typeof asViewer>[0]>[0]
async function inWs(fd: FormData, v: V, ctx: { ip: string }): Promise<{ ws: WorkspaceRow; a: Actor }> {
  const ws = await getWorkspace(str(fd, 'ws'), v.user.id)
  if (!ws) throw new AppError('NOT_FOUND', 'Workspace not found.')
  return { ws, a: { user: v.user, ip: ctx.ip, via: 'session' } }
}
const num = (fd: FormData, k: string) => Number(str(fd, k))

export async function newScenarioAction(_p: FormState, fd: FormData): Promise<FormState> {
  return asViewer(async (v, _p2, ctx) => {
    const { ws, a } = await inWs(fd, v, ctx)
    const s = await createScenario(a, ws, { name: str(fd, 'name'), params: JSON.parse(str(fd, 'params') || '{}'), seed: str(fd, 'seed') || undefined })
    revalidatePath(`/w/${ws.slug}`, 'layout')
    return { redirect: `/w/${ws.slug}/scenarios/${s.id}` }
  })
}

export async function saveScenarioAction(_p: FormState, fd: FormData): Promise<FormState> {
  return asViewer(async (v, _p2, ctx) => {
    const { ws, a } = await inWs(fd, v, ctx)
    let params: unknown
    try { params = JSON.parse(str(fd, 'params')) } catch { throw new AppError('BAD_REQUEST', 'The parameters are not valid JSON.') }
    await updateScenario(a, ws, str(fd, 'id'), { name: str(fd, 'name'), params, seed: str(fd, 'seed'), version: num(fd, 'version') })
    revalidatePath(`/w/${ws.slug}`, 'layout')
    return { ok: 'Saved.' }
  })
}

export async function deleteScenarioAction(_p: FormState, fd: FormData): Promise<FormState> {
  return asViewer(async (v, _p2, ctx) => {
    const { ws, a } = await inWs(fd, v, ctx)
    await deleteScenario(a, ws, str(fd, 'id'))
    return { redirect: `/w/${ws.slug}/scenarios` }
  })
}

export async function forkScenarioAction(_p: FormState, fd: FormData): Promise<FormState> {
  return asViewer(async (v, _p2, ctx) => {
    const { ws, a } = await inWs(fd, v, ctx)
    const s = await forkScenario(a, ws, str(fd, 'id'))
    return { redirect: `/w/${ws.slug}/scenarios/${s.id}` }
  })
}

export async function shareScenarioAction(_p: FormState, fd: FormData): Promise<FormState> {
  return asViewer(async (v, _p2, ctx) => {
    const { ws, a } = await inWs(fd, v, ctx)
    const days = str(fd, 'days')
    const r = await shareScenario(a, ws, str(fd, 'id'), days ? Number(days) : undefined)
    revalidatePath(`/w/${ws.slug}/scenarios/${str(fd, 'id')}`)
    return { ok: `Shared. Anyone with the link can run it: /s/${r.shortId}` }
  })
}

export async function unshareScenarioAction(_p: FormState, fd: FormData): Promise<FormState> {
  return asViewer(async (v, _p2, ctx) => {
    const { ws, a } = await inWs(fd, v, ctx)
    await unshareScenario(a, ws, str(fd, 'id'))
    revalidatePath(`/w/${ws.slug}/scenarios/${str(fd, 'id')}`)
    return { ok: 'The link no longer works.' }
  })
}

export async function newStrategyAction(_p: FormState, fd: FormData): Promise<FormState> {
  return asViewer(async (v, _p2, ctx) => {
    const { ws, a } = await inWs(fd, v, ctx)
    let params: unknown
    try { params = JSON.parse(str(fd, 'params') || '{}') } catch { throw new AppError('BAD_REQUEST', 'The parameters are not valid JSON.') }
    const s = await createStrategy(a, ws, { name: str(fd, 'name'), params, note: str(fd, 'note') })
    revalidatePath(`/w/${ws.slug}`, 'layout')
    return { redirect: `/w/${ws.slug}/strategies/${s.id}` }
  })
}

export async function newVersionAction(_p: FormState, fd: FormData): Promise<FormState> {
  return asViewer(async (v, _p2, ctx) => {
    const { ws, a } = await inWs(fd, v, ctx)
    let params: unknown
    try { params = JSON.parse(str(fd, 'params')) } catch { throw new AppError('BAD_REQUEST', 'The parameters are not valid JSON.') }
    const s = await addStrategyVersion(a, ws, str(fd, 'id'), { params, note: str(fd, 'note'), name: str(fd, 'name') })
    revalidatePath(`/w/${ws.slug}/strategies/${str(fd, 'id')}`)
    return { ok: `Saved as version ${s.current_version}.` }
  })
}

export async function deleteStrategyAction(_p: FormState, fd: FormData): Promise<FormState> {
  return asViewer(async (v, _p2, ctx) => {
    const { ws, a } = await inWs(fd, v, ctx)
    await deleteStrategy(a, ws, str(fd, 'id'))
    return { redirect: `/w/${ws.slug}/strategies` }
  })
}

export async function deleteRunAction(_p: FormState, fd: FormData): Promise<FormState> {
  return asViewer(async (v, _p2, ctx) => {
    const { ws, a } = await inWs(fd, v, ctx)
    await deleteRun(a, ws, str(fd, 'id'))
    return { redirect: `/w/${ws.slug}/runs` }
  })
}

export async function forkLibraryAction(fd: FormData): Promise<void> {
  const r = await asViewer(async (v, _p2, ctx) => {
    const { ws, a } = await inWs(fd, v, ctx)
    const f = await forkLibraryItem(a, ws, str(fd, 'id'))
    return { redirect: `/w/${ws.slug}/${f.kind === 'scenario' ? 'scenarios' : 'strategies'}/${f.id}` }
  })
  void r
}

// ---------------------------------------------------------------------------------------------------------------- members

export async function addMemberAction(_p: FormState, fd: FormData): Promise<FormState> {
  return asViewer(async (v) => {
    await addMember(v.user.id, str(fd, 'ws'), str(fd, 'email'), str(fd, 'role') as WsRole)
    revalidatePath(`/w/${str(fd, 'ws')}/members`)
    return { ok: 'Added. They get a notification.' }
  })
}
export async function roleAction(fd: FormData): Promise<void> {
  await asViewer(async (v) => { await setMemberRole(v.user.id, str(fd, 'ws'), str(fd, 'user'), str(fd, 'role') as WsRole); revalidatePath(`/w/${str(fd, 'ws')}/members`) })
}
export async function removeMemberAction(fd: FormData): Promise<void> {
  await asViewer(async (v) => { await removeMember(v.user.id, str(fd, 'ws'), str(fd, 'user')); revalidatePath(`/w/${str(fd, 'ws')}/members`) })
}
export async function updateWorkspaceAction(_p: FormState, fd: FormData): Promise<FormState> {
  return asViewer(async (v) => {
    await updateWorkspace(v.user.id, str(fd, 'ws'), { name: str(fd, 'name'), bankroll: num(fd, 'bankroll'), seed: num(fd, 'seed') })
    revalidatePath(`/w/${str(fd, 'ws')}`, 'layout')
    return { ok: 'Saved.' }
  })
}
export async function newTeamAction(_p: FormState, fd: FormData): Promise<FormState> {
  return asViewer(async (v) => {
    const w = await createTeamWorkspace(v.user.id, str(fd, 'name'))
    return { redirect: `/w/${w.slug}/members` }
  })
}
export async function deleteWorkspaceAction(_p: FormState, fd: FormData): Promise<FormState> {
  return asViewer(async (v) => {
    await confirmPassword(v.user, str(fd, 'password'))
    await deleteWorkspace(v.user.id, str(fd, 'ws'))
    return { redirect: '/' }
  })
}
