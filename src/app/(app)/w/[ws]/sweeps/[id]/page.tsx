import { Heatmap } from '@/components/sim/charts'
import { PageHead, Panel } from '@/components/ui/bits'
import { LinkButton } from '@/components/ui/button'
import { requireWorkspace } from '@/server/session'
import { getSweep } from '@/server/sims'

export const metadata = { title: 'Sweep' }
export const dynamic = 'force-dynamic'

export default async function SweepPage({ params }: { params: Promise<{ ws: string; id: string }> }) {
  const p = await params
  const { ws } = await requireWorkspace(p.ws)
  const s = await getSweep(ws, p.id)
  const best = [...s.cells].sort((a, b) => b.mean - a.mean)[0]
  return (
    <>
      <PageHead title={`Sweep: ${s.axes.map((a) => a.key).join(' by ')}`} sub={`${s.scenario_name} with ${s.strategy_name}. ${s.cells_done} of ${s.cells_total} cells, ${s.seeds_per_cell} seed${s.seeds_per_cell === 1 ? '' : 's'} per cell starting at ${s.first_seed}. Engine ${s.engine_version}.`} action={<LinkButton href={`/w/${ws.slug}/runs`} variant="secondary">All runs</LinkButton>} />
      <Panel title="Mean final profit and loss"><Heatmap axes={s.axes} cells={s.cells} /></Panel>
      {best && <p className="mt-4 text-sm text-ink-2">Best cell: <span className="num">{Object.entries(best.params).map(([k, v]) => `${k} ${v}`).join(', ')}</span> with a mean of <span className="num">${(best.mean / 100).toFixed(2)}</span> (5th to 95th percentile ${(best.p5 / 100).toFixed(2)} to ${(best.p95 / 100).toFixed(2)}), about {best.fills.toFixed(0)} fills a run.</p>}
    </>
  )
}
