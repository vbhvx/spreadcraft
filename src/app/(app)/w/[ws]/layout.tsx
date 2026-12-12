import { AppShell } from '@/components/app/shell'
import { currentPath, requireWorkspace } from '@/server/session'
import { listWorkspaces } from '@/server/workspaces'

export default async function WorkspaceLayout({ children, params }: { children: React.ReactNode; params: Promise<{ ws: string }> }) {
  const { ws: slug } = await params
  const { viewer, ws } = await requireWorkspace(slug)
  const path = (await currentPath()).split('?')[0]!
  return <AppShell user={viewer.user} ws={ws} workspaces={await listWorkspaces(viewer.user.id)} path={path}>{children}</AppShell>
}
