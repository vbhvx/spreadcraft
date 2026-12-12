import Link from 'next/link'
import { Empty, PageHead, Table, Td, Th, fmtDate } from '@/components/ui/bits'
import { Input } from '@/components/ui/form'
import { Button } from '@/components/ui/button'
import { describeAction } from '@/lib/audit-text'
import { requireWorkspace } from '@/server/session'
import { searchAudit } from '@/server/audit'

export const metadata = { title: 'Activity' }
export const dynamic = 'force-dynamic'

export default async function Activity({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ q?: string; before?: string }> }) {
  const { viewer, ws } = await requireWorkspace((await params).ws)
  const sp = await searchParams
  const before = sp.before && /^\d+$/.test(sp.before) ? Number(sp.before) : undefined
  const audit = await searchAudit(`w:${ws.id}`, { q: sp.q, before, limit: 50 })
  return (
    <>
      <PageHead title="Activity" sub="The audit log of this workspace, newest first. It is append-only and hash-chained: each entry commits to the one before it." />
      <form className="mb-3 flex gap-2" role="search"><label htmlFor="aq" className="sr-only">Search the audit log</label><Input id="aq" name="q" defaultValue={sp.q ?? ''} placeholder="scenario, run, member" className="max-w-xs" /><Button variant="secondary" type="submit">Search</Button></form>
      {audit.length === 0 ? <Empty title="No entries">Saving a run, sharing a scenario or changing a member shows up here.</Empty> : (
        <div className="rounded-lg border border-line bg-surface">
          <Table caption="Audit log">
            <thead><tr><Th>When</Th><Th>Who</Th><Th>Action</Th><Th>Target</Th></tr></thead>
            <tbody>{audit.map((a) => <tr key={a.id}><Td className="whitespace-nowrap text-muted">{fmtDate(a.created_at, viewer.user.timezone)}</Td><Td>{a.actor_type === 'api_key' ? 'API key' : a.actor_label}</Td><Td>{describeAction(a.action)}<span className="num block text-xs text-muted">{a.action}</span></Td><Td mono className="break-all text-muted">{a.target || '-'}</Td></tr>)}</tbody>
          </Table>
        </div>
      )}
      {audit.length === 50 && <Link href={`/w/${ws.slug}/activity?${sp.q ? `q=${encodeURIComponent(sp.q)}&` : ''}before=${audit[audit.length - 1]!.id}`} className="mt-3 inline-block text-sm text-accent underline">Older</Link>}
    </>
  )
}
