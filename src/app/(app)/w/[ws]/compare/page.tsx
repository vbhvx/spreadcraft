import Link from 'next/link'
import { OverlayChart } from '@/components/sim/charts'
import { PageHead, Panel, Table, Td, Th } from '@/components/ui/bits'
import { Button } from '@/components/ui/button'
import { plusMinusTone, usd } from '@/lib/format'
import { recordEvent } from '@/server/dashboard'
import { requireWorkspace } from '@/server/session'
import { getRunsByIds, listRuns } from '@/server/sims'
import type { RunRow } from '@/server/sims'

export const metadata = { title: 'Compare' }
export const dynamic = 'force-dynamic'

const diffKeys = (rows: Array<Record<string, unknown>>): string[] => {
  const keys = new Set<string>()
  const flat = (o: unknown, pre = ''): Record<string, unknown> => (o && typeof o === 'object' ? Object.entries(o as object).reduce((a, [k, v]) => ({ ...a, ...flat(v, `${pre}${k}.`) }), {}) : { [pre.slice(0, -1)]: o })
  const flats = rows.map((r) => flat(r))
  for (const f of flats) for (const k of Object.keys(f)) if (flats.some((g) => g[k] !== f[k])) keys.add(k)
  return [...keys]
}

export default async function Compare({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { viewer: v, ws } = await requireWorkspace((await params).ws)
  const sp = await searchParams
  const all = await listRuns(ws, { limit: 100 })
  const ids = ['a', 'b', 'c', 'd'].map((k) => sp[k]).filter((x): x is string => !!x)
  const runs = (await getRunsByIds(ws, ids)) as RunRow[]
  if (runs.length >= 2) await recordEvent(v.user.id, ws.id, 'compare', runs.map((r) => r.id).sort().slice(0, 2).join(':'))
  const label = (r: RunRow, i: number) => `${'ABCD'[i]}: ${r.strategy_name}, seed ${r.seed}`
  const diffs = diffKeys(runs.map((r) => ({ scenario: r.scenario_params, strategy: r.strategy_params, seed: r.seed })))
  const get = (r: RunRow, k: string) => k.split('.').reduce((a: any, p) => a?.[p], { scenario: r.scenario_params, strategy: r.strategy_params, seed: r.seed } as any)
  const rows: Array<[string, (r: RunRow) => string, ((r: RunRow) => number) | null]> = [
    ['Final P&L', (r) => usd(r.summary.pnl.total, true), (r) => r.summary.pnl.total],
    ['Spread captured', (r) => usd(r.summary.pnl.spreadCapture, true), (r) => r.summary.pnl.spreadCapture],
    ['Inventory marked to mid', (r) => usd(r.summary.pnl.inventory, true), (r) => r.summary.pnl.inventory],
    ['Settlement', (r) => usd(r.summary.pnl.settlement, true), (r) => r.summary.pnl.settlement],
    ['Fills', (r) => String(r.summary.fills.count), null], ['Largest inventory', (r) => String(r.summary.inventory.max), null],
    ['Max drawdown', (r) => usd(-r.summary.maxDrawdown), null], ['Adverse selection, 10 s (ticks)', (r) => r.summary.adverse.ticks10s.toFixed(2), null],
    ['Sharpe-like', (r) => r.summary.sharpeLike.toFixed(3), null], ['Quoting uptime', (r) => `${r.summary.quoteUptimePct.toFixed(0)}%`, null], ['Outcome', (r) => (r.summary.outcome ? 'YES' : 'NO'), null],
  ]
  return (
    <>
      <PageHead title="Compare" sub="Pick up to four saved runs. Runs of the same scenario and seed isolate the effect of a strategy change; the table below names exactly what differs." />
      <Panel title="Choose runs" className="mb-6">
        <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" method="get">
          {(['a', 'b', 'c', 'd'] as const).map((k, i) => (
            <div key={k} className="space-y-1"><label htmlFor={`c-${k}`} className="text-sm font-medium">Run {'ABCD'[i]}{i > 1 ? ' (optional)' : ''}</label>
              <select id={`c-${k}`} name={k} defaultValue={sp[k] ?? ''} className="h-10 w-full rounded-md border border-line-strong bg-surface px-2 text-sm"><option value="">None</option>{all.map((r) => <option key={r.id} value={r.id}>{r.scenario_name}, {r.strategy_name}, seed {r.seed}, {usd(r.summary.pnl.total, true)}</option>)}</select></div>
          ))}
          <div className="sm:col-span-2 lg:col-span-4"><Button type="submit">Compare</Button></div>
        </form>
        {all.length < 2 && <p className="mt-3 text-sm text-muted">You need two saved runs. Run the baseline, widen the spread, run again with the same seed, and save both in the <Link href={`/w/${ws.slug}/simulator`} className="text-accent underline">simulator</Link>.</p>}
      </Panel>
      {runs.length >= 2 && (
        <div className="space-y-6">
          <OverlayChart title="Profit and loss over simulated time, in cents" lines={runs.map((r, i) => ({ label: label(r, i), values: r.series.equity.map((x) => x - r.summary.startCash), step: r.series.step }))} />
          <Panel title="What differs">
            {diffs.length === 0 ? <p className="text-sm text-muted">These runs have identical inputs.</p> : (
              <Table caption="Parameters that differ between the runs"><thead><tr><Th>Parameter</Th>{runs.map((r, i) => <Th key={r.id} right>{'ABCD'[i]}</Th>)}</tr></thead>
                <tbody>{diffs.map((k) => <tr key={k}><Td mono>{k}</Td>{runs.map((r) => <Td key={r.id} right mono>{String(get(r, k))}</Td>)}</tr>)}</tbody></Table>
            )}
          </Panel>
          <Panel title="Results side by side">
            <Table caption="Run metrics"><thead><tr><Th>Metric</Th>{runs.map((r, i) => <Th key={r.id} right><Link href={`/w/${ws.slug}/runs/${r.id}`} className="hover:underline">{'ABCD'[i]}</Link></Th>)}</tr></thead>
              <tbody>{rows.map(([name, f, n]) => <tr key={name}><Td>{name}</Td>{runs.map((r) => <Td key={r.id} right mono className={n ? plusMinusTone(n(r)) : undefined}>{f(r)}</Td>)}</tr>)}</tbody></Table>
          </Panel>
        </div>
      )}
    </>
  )
}
