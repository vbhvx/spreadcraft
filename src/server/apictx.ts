import type { ApiCtx } from './api'
import { AppError } from './errors'
import { getWorkspace, listWorkspaces } from './workspaces'
import type { WorkspaceRow } from './workspaces'
import type { Actor } from './sims'

/**
 * The workspace an API call acts in. A key belongs to exactly one workspace and can reach nothing else (a key aimed at another workspace gets 404).
 * A browser session names the workspace with ?workspace=<slug> or an X-Workspace header, and must be a member of it.
 */
export async function apiWorkspace(c: ApiCtx): Promise<WorkspaceRow> {
  const slug = c.url.searchParams.get('workspace') ?? c.req.headers.get('x-workspace')
  if (c.p.type === 'api_key') {
    const w = (await listWorkspaces(c.p.userId)).find((x) => x.id === c.p.workspaceId)
    if (!w || (slug && slug !== w.slug)) throw new AppError('NOT_FOUND', 'Workspace not found.')
    return w
  }
  if (!slug) throw new AppError('BAD_REQUEST', 'Name the workspace: add ?workspace=<slug>.')
  const w = await getWorkspace(slug, c.p.userId)
  if (!w) throw new AppError('NOT_FOUND', 'Workspace not found.')
  return w
}

export const actorOf = (c: ApiCtx): Actor => ({ user: c.p.user, ip: c.ip, via: c.p.type === 'api_key' ? 'api_key' : 'session' })

export const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null)
