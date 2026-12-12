import { AppShell } from '@/components/app/shell'
import { currentPath, requireViewer } from '@/server/session'
import { homeWorkspace, listWorkspaces } from '@/server/workspaces'
import { notFound } from 'next/navigation'

/** Account pages (settings, help) show the chrome of the person's own workspace. */
export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const v = await requireViewer()
  const ws = await homeWorkspace(v.user.id)
  if (!ws) notFound()
  const path = (await currentPath()).split('?')[0]!
  return <AppShell user={v.user} ws={ws} workspaces={await listWorkspaces(v.user.id)} path={path}>{children}</AppShell>
}
