import Link from 'next/link'
import { Badge, Empty, PageHead, Panel, Table, Td, Th, fmtDate } from '@/components/ui/bits'
import { LinkButton } from '@/components/ui/button'
import { Histogram } from '@/components/sim/charts'
import { plusMinusTone, usd } from '@/lib/format'
import { requireWorkspace } from '@/server/session'
import { getBatch, listBatches, listRuns, listSweeps } from '@/server/sims'

export const metadata = { title: 'Runs' }
export const dynamic = 'force-dynamic'

export default async function Runs({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ batch?: string }> }) {
  const { viewer: v, ws } = await requireWorkspace((await params).ws)
  const sp = await searchParams
  const [runs, batches, sweeps] = await Promise.all([listRuns(ws, { limit: 100 }), listBatches(ws), listSweeps(ws)])
  const open = sp.batch ? await getBatch(ws, sp.batch).catch(() => null) : null
  const base = `/w/${ws.slug}`
  return (
    <>
      <PageHead title="Runs" sub="Stored runs keep their inputs and a fingerprint, so any of them can be played back exactly. Batches and sweeps are listed below." action={runs.length >= 2 ? <LinkButton href={`${base}/compare?a=${runs[1]!.id}&b=${runs[0]!.id}`} variant="secondary">Compare latest two</LinkButton> : undefined} />
      {runs.length === 0 ? <Empty title="No saved runs">Open the simulator, press Run simulation, then Save run.</Empty> : (
        <div className="rounded-lg border border-line bg-surface">
          <Table caption="Saved runs">
            <thead><tr><Th>Scenario</Th><Th>Strategy</Th><Th right>Seed</Th><Th right>Final P&amp;L</Th><Th right>Fills</Th><Th right>Drawdown</Th><Th>When</Th></tr></thead>
            <tbody>{runs.map((r) => (
              <tr key={r.id}>
                <Td><Link href={`${base}/runs/${r.id}`} className="font-medium hover:underline">{r.scenario_name}</Link></Td><Td className="text-ink-2">{r.strategy_name}</Td><Td right mono>{r.seed}</Td>
                <Td right mono className={plusMinusTone(r.summary.pnl.total)}>{usd(r.summary.pnl.total, true)}</Td><Td right mono>{r.summary.fills.count}</Td><Td right mono>{usd(-r.summary.maxDrawdown)}</Td>
                <Td className="whitespace-nowrap text-muted">{fmtDate(r.created_at, v.user.timezone)}</Td>
              </tr>
            ))}</tbody>
          </Table>
        </div>
      )}
      <h2 className="mb-3 mt-10 text-lg font-semibold">Batches</h2>
      {open && (
        <Panel title={`Batch of ${open.n_seeds} seeds: ${open.scenario_name}`} className="mb-4">
          <p className="mb-3 text-sm text-muted">{open.strategy_name}, seeds {open.first_seed} to {open.first_seed + open.n_seeds - 1}, engine {open.engine_version}.</p>
          <Histogram bins={open.aggregate.dist.histogram} />
          <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-5">
            {([['Mean', open.aggregate.dist.mean], ['Median', open.aggregate.dist.median], ['5th pct', open.aggregate.dist.p5], ['95th pct', open.aggregate.dist.p95]] as const).map(([l, x]) => <div key={l} className="rounded-md border border-line px-2 py-1"><dt className="text-xs text-muted">{l}</dt><dd className={`num font-semibold ${plusMinusTone(x)}`}>{usd(x, true)}</dd></div>)}
            <div className="rounded-md border border-line px-2 py-1"><dt className="text-xs text-muted">Profitable seeds</dt><dd className="num font-semibold">{(open.aggregate.dist.winRate * 100).toFixed(0)}%</dd></div>
          </dl>
        </Panel>
      )}
      {batches.length === 0 ? <p className="text-sm text-muted">No batches yet. Run many seeds from the simulator and save the batch.</p> : (
        <div className="rounded-lg border border-line bg-surface">
          <Table caption="Saved batches"><thead><tr><Th>Scenario</Th><Th>Strategy</Th><Th right>Seeds</Th><Th right>Mean P&amp;L</Th><Th right>Profitable</Th><Th>When</Th></tr></thead>
            <tbody>{batches.map((b) => <tr key={b.id}><Td><Link href={`${base}/runs?batch=${b.id}`} className="font-medium hover:underline">{b.scenario_name}</Link></Td><Td className="text-ink-2">{b.strategy_name}</Td><Td right mono>{b.n_seeds}</Td><Td right mono className={plusMinusTone(b.aggregate.dist.mean)}>{usd(b.aggregate.dist.mean, true)}</Td><Td right mono>{(b.aggregate.dist.winRate * 100).toFixed(0)}%</Td><Td className="whitespace-nowrap text-muted">{fmtDate(b.created_at, v.user.timezone)}</Td></tr>)}</tbody></Table>
        </div>
      )}
      <h2 className="mb-3 mt-10 text-lg font-semibold">Sweeps</h2>
      {sweeps.length === 0 ? <p className="text-sm text-muted">No sweeps yet.</p> : (
        <div className="rounded-lg border border-line bg-surface">
          <Table caption="Saved sweeps"><thead><tr><Th>Scenario</Th><Th>Axes</Th><Th right>Cells</Th><Th right>Seeds per cell</Th><Th>When</Th></tr></thead>
            <tbody>{sweeps.map((s) => <tr key={s.id}><Td><Link href={`${base}/sweeps/${s.id}`} className="font-medium hover:underline">{s.scenario_name}</Link><span className="block text-xs text-muted">{s.strategy_name}</span></Td><Td>{s.axes.map((a) => a.key).join(' by ')}</Td><Td right mono>{s.cells_done}/{s.cells_total}</Td><Td right mono>{s.seeds_per_cell}</Td><Td className="whitespace-nowrap text-muted">{fmtDate(s.created_at, v.user.timezone)}</Td></tr>)}</tbody></Table>
        </div>
      )}
      <p className="mt-6 text-xs text-muted"><Badge>note</Badge> Runs on a retired engine version would show a replay notice; this workspace uses engine 1.0.0, which is active.</p>
    </>
  )
}
