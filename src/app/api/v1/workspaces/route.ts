import { route } from '@/server/api'
import { listWorkspaces } from '@/server/workspaces'

export const dynamic = 'force-dynamic'

export const GET = route(async (c) => ({ data: (await listWorkspaces(c.p.userId)).map((w) => ({ slug: w.slug, name: w.name, kind: w.kind, role: w.role, members: w.members })) }), { perm: 'member', name: 'workspaces.list' })
