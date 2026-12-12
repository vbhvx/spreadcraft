import Link from 'next/link'
import { Badge, PageHead, Panel, Table, Td, Th, fmtDate } from '@/components/ui/bits'
import { describeAction } from '@/lib/audit-text'
import { listOauthAccounts } from '@/server/identity'
import { requireWorkspace } from '@/server/session'
import { searchAudit, userScope } from '@/server/audit'

export const metadata = { title: 'Profile' }
export const dynamic = 'force-dynamic'

export default async function Profile({ params }: { params: Promise<{ ws: string }> }) {
  const { viewer: v } = await requireWorkspace((await params).ws)
  const u = v.user
  const [oauth, history] = await Promise.all([listOauthAccounts(u.id), searchAudit(userScope(u.id), { limit: 25 })])
  return (
    <>
      <PageHead title="Your profile" sub="Personal information, connected accounts and your own activity history." action={<Link href="/settings/profile" className="text-sm text-accent hover:underline">Edit in account settings</Link>} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Personal information">
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
            <dt className="text-muted">Name</dt><dd>{u.name || 'Not set'}</dd>
            <dt className="text-muted">Email</dt><dd className="break-all">{u.email} {u.email_verified_at ? <Badge tone="ok">verified</Badge> : <Badge tone="warn">not verified</Badge>}</dd>
            <dt className="text-muted">Role</dt><dd>{u.role_title || 'Not set'}</dd>
            <dt className="text-muted">Organization</dt><dd>{u.org_name || 'Not set'}</dd>
            <dt className="text-muted">Default risk profile</dt><dd>{u.default_risk}</dd>
            <dt className="text-muted">Time zone</dt><dd>{u.timezone}</dd>
            <dt className="text-muted">Member since</dt><dd>{fmtDate(u.created_at, u.timezone)}</dd>
          </dl>
        </Panel>
        <Panel title="Connected accounts">
          <ul className="space-y-2 text-sm">
            {(['google', 'github'] as const).map((p) => { const c = oauth.find((o) => o.provider === p); return <li key={p} className="flex items-center justify-between gap-3"><span className="capitalize">{p}</span>{c ? <Badge tone="ok">connected {fmtDate(c.created_at, u.timezone)}</Badge> : <Badge>not connected</Badge>}</li> })}
          </ul>
          <p className="mt-3 text-xs text-muted">Providers link by verified email. In this build the provider screens are simulated; sign in with one from the login page to connect it.</p>
        </Panel>
      </div>
      <h2 className="mb-3 mt-8 text-lg font-semibold">Activity history</h2>
      <div className="rounded-lg border border-line bg-surface">
        <Table caption="Your account activity">
          <thead><tr><Th>When</Th><Th>What</Th><Th>Address</Th></tr></thead>
          <tbody>{history.map((a) => <tr key={a.id}><Td className="whitespace-nowrap text-muted">{fmtDate(a.created_at, u.timezone)}</Td><Td>{describeAction(a.action)}</Td><Td mono className="text-muted">{a.ip || '-'}</Td></tr>)}</tbody>
        </Table>
      </div>
    </>
  )
}
