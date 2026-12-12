import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Empty, PageHead, fmtDate } from '@/components/ui/bits'
import { listNotifications } from '@/server/notifications'
import { requireWorkspace } from '@/server/session'
import { cn } from '@/lib/cn'
import { markAllReadAction, markReadAction } from '@/app/shared-actions'

export const metadata = { title: 'Notifications' }
export const dynamic = 'force-dynamic'

export default async function Notifications({ params }: { params: Promise<{ ws: string }> }) {
  const { viewer: v, ws } = await requireWorkspace((await params).ws)
  const list = await listNotifications(v.user.id, ws.id)
  const unread = list.filter((n) => !n.read_at).length
  return (
    <>
      <PageHead title="Notifications" sub="A batch or sweep finishing, someone forking a scenario you shared, and security notices." action={unread > 0 ? <form action={markAllReadAction}><input type="hidden" name="ws" value={ws.id} /><Button variant="secondary">Mark all read</Button></form> : undefined} />
      {list.length === 0 ? <Empty title="Nothing here yet">Run a batch of seeds or share a scenario, and the news lands here.</Empty> : (
        <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
          {list.map((n) => (
            <li key={n.id} className={cn('flex flex-wrap items-start justify-between gap-3 p-4', !n.read_at && 'bg-accent-soft')}>
              <div className="min-w-0">
                <p className="text-sm font-medium">{n.href ? <Link href={n.href} className="hover:underline">{n.title}</Link> : n.title}{!n.read_at && <span className="ml-2 text-xs text-accent">new</span>}</p>
                {n.body && <p className="mt-0.5 text-sm text-ink-2">{n.body}</p>}
                <p className="mt-1 text-xs text-muted">{fmtDate(n.created_at, v.user.timezone)}</p>
              </div>
              {!n.read_at && <form action={markReadAction}><input type="hidden" name="id" value={n.id} /><button className="inline-flex min-h-9 items-center text-sm text-accent hover:underline">Mark read</button></form>}
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
