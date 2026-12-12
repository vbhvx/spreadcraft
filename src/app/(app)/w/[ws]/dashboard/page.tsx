import Link from 'next/link'
import { Checklist } from '@/components/app/checklist'
import { Badge, Empty, Meter, PageHead, Panel, Table, Td, Th, fmtDate } from '@/components/ui/bits'
import { LinkButton } from '@/components/ui/button'
import { describeAction } from '@/lib/audit-text'
import { plusMinusTone, usd } from '@/lib/format'
import { dashboardData } from '@/server/dashboard'
import { requireWorkspace } from '@/server/session'

export const metadata = { title: 'Dashboard' }
export const dynamic = 'force-dynamic'

export default async function Dashboard({ params }: { params: Promise<{ ws: string }> }) {
  const { viewer: v, ws } = await requireWorkspace((await params).ws)
  const d = await dashboardData(v.user, ws)
  const base = `/w/${ws.slug}`
  const u = d.usage
  return (
    <>
      <PageHead title={ws.name} sub="Build a market, quote it, and see whether the maker survives." action={
        <div className="flex flex-wrap gap-2">
          <LinkButton href={`${base}/simulator`}>Open simulator</LinkButton>
          <LinkButton href={`${base}/scenarios?new=1`} variant="secondary">New scenario</LinkButton>
          <LinkButton href={`${base}/strategies?new=1`} variant="secondary">New strategy</LinkButton>
          <LinkButton href="/settings/security" variant="secondary">Create API key</LinkButton>
        </div>
      } />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          <Panel title="Recent runs" action={<Link href={`${base}/runs`} className="text-sm text-accent hover:underline">All runs</Link>}>
            {d.runs.length === 0 ? <Empty title="No saved runs yet">Open the simulator, run the sample, and press Save run.</Empty> : (
              <Table caption="Recent runs with final profit and loss">
                <thead><tr><Th>Run</Th><Th>Seed</Th><Th right>Final P&amp;L</Th><Th right>Fills</Th><Th>When</Th></tr></thead>
                <tbody>{d.runs.map((r) => (
                  <tr key={r.id}>
                    <Td><Link href={`${base}/runs/${r.id}`} className="font-medium hover:underline">{r.scenario_name}</Link><span className="block text-xs text-muted">{r.strategy_name}</span></Td>
                    <Td mono>{r.seed}</Td>
                    <Td right mono className={plusMinusTone(r.summary.pnl.total)}>{usd(r.summary.pnl.total, true)}</Td>
                    <Td right mono>{r.summary.fills.count}</Td>
                    <Td className="whitespace-nowrap text-muted">{fmtDate(r.created_at, v.user.timezone)}</Td>
                  </tr>
                ))}</tbody>
              </Table>
            )}
          </Panel>
          <div className="grid gap-6 md:grid-cols-2">
            <Panel title={`Scenarios (${d.scenarioCount})`} action={<Link href={`${base}/scenarios`} className="text-sm text-accent hover:underline">All</Link>}>
              <ul className="space-y-2 text-sm">{d.scenarios.map((s) => <li key={s.id} className="flex items-center justify-between gap-2"><Link href={`${base}/scenarios/${s.id}`} className="truncate hover:underline">{s.name}</Link>{s.is_sample && <Badge>sample</Badge>}</li>)}</ul>
            </Panel>
            <Panel title={`Strategies (${d.strategyCount})`} action={<Link href={`${base}/strategies`} className="text-sm text-accent hover:underline">All</Link>}>
              <ul className="space-y-2 text-sm">{d.strategies.map((s) => <li key={s.id} className="flex items-center justify-between gap-2"><Link href={`${base}/strategies/${s.id}`} className="truncate hover:underline">{s.name}</Link><span className="num text-xs text-muted">v{s.current_version}</span></li>)}</ul>
            </Panel>
          </div>
          <Panel title="Recent activity" action={<Link href={`${base}/activity`} className="text-sm text-accent hover:underline">Audit log</Link>}>
            {d.activity.length === 0 ? <p className="text-sm text-muted">Nothing yet.</p> : <ul className="space-y-2 text-sm">{d.activity.map((a) => <li key={a.id} className="flex justify-between gap-3"><span>{describeAction(a.action)}</span><span className="shrink-0 text-xs text-muted">{fmtDate(a.created_at, v.user.timezone)}</span></li>)}</ul>}
          </Panel>
        </div>
        <div className="min-w-0 space-y-6">
          <Panel title="Get started">
            <Checklist items={d.checklist.map((c) => ({ id: c.key, label: c.title, hint: c.hint, done: c.done, href: c.href }))} />
          </Panel>
          <Panel title={`Usage this month (${u.plan.name})`} action={<Link href="/settings/billing" className="text-sm text-accent hover:underline">Plan</Link>}>
            <div className="space-y-4">
              <Meter label="Saved runs" used={u.runs} limit={u.plan.runsPerMonth} />
              <Meter label="Batch seeds" used={u.batchSeeds} limit={u.plan.batchSeedsPerMonth} />
              <p className="text-xs text-muted">Compute time this month: <span className="num">{(u.computeMs / 1000).toFixed(1)} s</span> of simulation work. Resets on the first of the month (UTC).</p>
            </div>
          </Panel>
        </div>
      </div>
    </>
  )
}
