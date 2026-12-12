import Link from 'next/link'
import { LineChart } from '@/components/ui/chart'
import { Meter, PageHead, Panel, Table, Td, Th } from '@/components/ui/bits'
import { analytics } from '@/server/dashboard'
import { requireWorkspace } from '@/server/session'
import { usd } from '@/lib/format'
import { cn } from '@/lib/cn'

export const metadata = { title: 'Analytics' }
export const dynamic = 'force-dynamic'

export default async function Analytics({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ days?: string }> }) {
  const { ws } = await requireWorkspace((await params).ws)
  const sp = await searchParams
  const days = [7, 14, 30, 90].includes(Number(sp.days)) ? Number(sp.days) : 30
  const a = await analytics(ws, days)
  const u = a.usage
  return (
    <>
      <PageHead title="Analytics" sub="Runs, compute time and quota use in this workspace. Compute time is the simulation work the server did, measured in milliseconds of processing, never simulated time." />
      <nav aria-label="Window" className="mb-5 flex gap-2">
        {[7, 14, 30, 90].map((d) => <Link key={d} href={`/w/${ws.slug}/analytics?days=${d}`} aria-current={d === days ? 'page' : undefined} className={cn('inline-flex h-9 items-center rounded-md px-3 text-sm', d === days ? 'bg-accent text-accent-ink' : 'border border-line-strong text-ink-2 hover:bg-surface-2')}>{d} days</Link>)}
      </nav>
      <dl className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-5">
        {([['Saved runs', String(a.totals.runs)], ['Batches', String(a.totals.batches)], ['Sweeps', String(a.totals.sweeps)], ['Compute time', `${(a.totals.computeMs / 1000).toFixed(1)} s`], ['Average run P&L', usd(a.totals.avgPnl, true)]] as const).map(([l, v]) => <div key={l} className="rounded-lg border border-line bg-surface p-3"><dt className="text-xs text-muted">{l}</dt><dd className="num text-xl font-semibold">{v}</dd></div>)}
      </dl>
      <div className="grid gap-6 lg:grid-cols-2">
        <LineChart title="Saved runs per day" labels={a.perDay.map((d) => d.day)} series={[{ label: 'Runs', values: a.perDay.map((d) => d.runs) }]} />
        <LineChart title="Compute time per day, ms" labels={a.perDay.map((d) => d.day)} series={[{ label: 'Compute ms', values: a.perDay.map((d) => d.computeMs), tone: 'ok' }]} unit=" ms" />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Panel title={`Quota this month (${u.plan.name} plan)`}>
          <div className="space-y-4"><Meter label="Saved runs" used={u.runs} limit={u.plan.runsPerMonth} /><Meter label="Batch seeds" used={u.batchSeeds} limit={u.plan.batchSeedsPerMonth} /></div>
          <p className="mt-3 text-xs text-muted">Period {u.period} (UTC). <Link href="/settings/billing" className="text-accent underline">Change plan</Link></p>
        </Panel>
        <Panel title="Per day">
          <div className="max-h-64 overflow-auto" tabIndex={0} role="region" aria-label="Per-day table"><Table caption="Runs, batches and compute time per day"><thead><tr><Th>Day</Th><Th right>Runs</Th><Th right>Batches and sweeps</Th><Th right>Compute ms</Th></tr></thead>
            <tbody>{[...a.perDay].reverse().map((d) => <tr key={d.day}><Td mono>{d.day}</Td><Td right mono>{d.runs}</Td><Td right mono>{d.batches}</Td><Td right mono>{d.computeMs}</Td></tr>)}</tbody></Table></div>
        </Panel>
      </div>
    </>
  )
}
