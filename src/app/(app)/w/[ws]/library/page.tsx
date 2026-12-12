import Link from 'next/link'
import { LibraryList } from '@/components/app/library-list'
import { PageHead } from '@/components/ui/bits'
import { listLibrary } from '@/server/library'
import { requireWorkspace } from '@/server/session'
import { WS_RANK } from '@/lib/plans'
import { forkLibraryAction } from '../actions'

export const metadata = { title: 'Library' }
export const dynamic = 'force-dynamic'

export default async function WsLibrary({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ kind?: string; q?: string }> }) {
  const { ws } = await requireWorkspace((await params).ws)
  const sp = await searchParams
  const items = await listLibrary({ kind: sp.kind, q: sp.q })
  const can = WS_RANK[ws.role] >= WS_RANK.member
  return (
    <>
      <PageHead title="Library" sub={<>Curated strategies and scenarios. Fork one into this workspace to edit it, or <Link href="/library" className="text-accent underline">see the public page</Link>.</>} />
      <LibraryList items={items} sp={sp} basePath={`/w/${ws.slug}/library`} fork={can ? { action: forkLibraryAction, ws: ws.slug } : undefined} tryBase={`/w/${ws.slug}/simulator`} />
    </>
  )
}
