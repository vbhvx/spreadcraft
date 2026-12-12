import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { ActionForm, Field, Input, Textarea } from '@/components/ui/form'
import { Badge, Empty, PageHead, Panel, fmtDate } from '@/components/ui/bits'
import { getThread, listThreads } from '@/server/inbox'
import { requireWorkspace } from '@/server/session'
import { cn } from '@/lib/cn'
import { newThreadAction, replyAction, statusAction } from './actions'

export const metadata = { title: 'Inbox' }
export const dynamic = 'force-dynamic'

export default async function Inbox({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ t?: string; new?: string; subject?: string }> }) {
  const { viewer: v, ws } = await requireWorkspace((await params).ws)
  const sp = await searchParams
  const threads = await listThreads(v.user.id, ws.id)
  const open = sp.t ? await getThread(v.user.id, sp.t) : undefined
  const base = `/w/${ws.slug}/inbox`
  return (
    <>
      <PageHead title="Inbox" sub="Support threads: start one, reply, close it and reopen it. The support desk is simulated: replies are saved, but no person answers." action={<Link href={`${base}?new=1`} className="text-sm text-accent hover:underline">New thread</Link>} />
      <div className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
        <nav aria-label="Threads"><ul className="divide-y divide-line rounded-lg border border-line bg-surface">
          {threads.length === 0 && <li className="p-4 text-sm text-muted">No threads yet.</li>}
          {threads.map((t) => (
            <li key={t.id}><Link href={`${base}?t=${t.id}`} className={cn('block p-3 hover:bg-surface-2', open?.thread.id === t.id && 'bg-surface-2')}>
              <span className="flex items-center justify-between gap-2"><span className="truncate text-sm font-medium">{t.subject}</span><Badge tone={t.status === 'open' ? 'ok' : 'neutral'}>{t.status}</Badge></span>
              <span className="mt-0.5 block text-xs text-muted">{fmtDate(t.updated_at, v.user.timezone)}</span>
            </Link></li>
          ))}
        </ul></nav>
        <div>
          {open ? (
            <Panel title={open.thread.subject} action={<form action={statusAction}><input type="hidden" name="id" value={open.thread.id} /><input type="hidden" name="status" value={open.thread.status === 'open' ? 'closed' : 'open'} /><Button variant="secondary" className="h-8">{open.thread.status === 'open' ? 'Close thread' : 'Reopen thread'}</Button></form>}>
              <ol className="space-y-3">
                {open.messages.map((m) => (
                  <li key={m.id} className={cn('rounded-md border p-3 text-sm', m.author === 'user' ? 'border-line bg-surface-2' : 'border-line bg-surface')}>
                    <p className="mb-1 text-xs text-muted">{m.author === 'user' ? 'You' : 'Spreadcraft support (simulated)'} &middot; {fmtDate(m.created_at, v.user.timezone)}</p>
                    <p className="whitespace-pre-wrap break-words">{m.body}</p>
                  </li>
                ))}
              </ol>
              {open.thread.status === 'open' ? (
                <ActionForm action={replyAction} submit="Send reply" className="mt-4"><input type="hidden" name="id" value={open.thread.id} /><Field label="Reply" htmlFor="reply"><Textarea id="reply" name="body" required maxLength={4000} /></Field></ActionForm>
              ) : <p className="mt-4 text-sm text-muted">Closed. Reopen the thread to reply.</p>}
            </Panel>
          ) : sp.new || threads.length === 0 ? (
            <Panel title="New thread">
              <ActionForm action={newThreadAction} submit="Send"><input type="hidden" name="ws" value={ws.slug} /><Field label="Subject" htmlFor="subject"><Input id="subject" name="subject" required maxLength={140} defaultValue={sp.subject ?? ''} /></Field><Field label="Message" htmlFor="body"><Textarea id="body" name="body" required maxLength={4000} /></Field></ActionForm>
            </Panel>
          ) : <Empty title="Pick a thread">Or start a new one.</Empty>}
        </div>
      </div>
    </>
  )
}
