import { Simulator } from '@/components/sim/simulator'
import { Badge } from '@/components/ui/bits'
import { ActionForm } from '@/components/ui/form'
import { LinkButton } from '@/components/ui/button'
import { requireWorkspace } from '@/server/session'
import { getRun, getEngineVersions, replayRun } from '@/server/sims'
import { WS_RANK } from '@/lib/plans'
import { deleteRunAction } from '../../actions'
import { saveBatchAction, saveRunAction, saveScenarioAction, saveStrategyAction, saveSweepAction, shareAction } from '../../simulator/actions'

export const metadata = { title: 'Run' }
export const dynamic = 'force-dynamic'

export default async function RunPage({ params, searchParams }: { params: Promise<{ ws: string; id: string }>; searchParams: Promise<{ t?: string }> }) {
  const p = await params
  const sp = await searchParams
  const { ws } = await requireWorkspace(p.ws)
  const run = await getRun(ws, p.id)
  const { matches } = replayRun(run)
  const engines = await getEngineVersions()
  const eng = engines.find((e) => e.version === run.engine_version)
  const can = WS_RANK[ws.role] >= WS_RANK.member
  const slug = ws.slug
  const t = sp.t && /^\d+$/.test(sp.t) ? Number(sp.t) : 0
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-surface px-4 py-3 text-sm">
        <span className="font-semibold">{run.scenario_name}</span><span className="text-ink-2">with {run.strategy_name}</span>
        <span className="num text-muted">seed {run.seed}</span><Badge>engine {run.engine_version}</Badge>
        <Badge tone={matches ? 'ok' : 'err'}>{matches ? 'log fingerprint verified' : 'fingerprint differs'}</Badge>
        <span className="num text-xs text-muted">{run.hash}</span>
        <span className="ml-auto flex gap-2"><LinkButton href={`/w/${slug}/compare?a=${run.id}`} variant="secondary" className="h-8">Compare</LinkButton>
          {can && <ActionForm action={deleteRunAction} submit="Delete run" variant="danger" className="[&_button]:h-8"><input type="hidden" name="ws" value={slug} /><input type="hidden" name="id" value={run.id} /></ActionForm>}</span>
      </div>
      {!matches && <p role="alert" className="rounded-md border border-err/40 bg-err-soft px-3 py-2 text-sm text-err">The log regenerated from the stored inputs does not match the stored fingerprint. The engine may have changed since this run was saved.</p>}
      {eng && eng.status !== 'active' && <p role="status" className="rounded-md border border-warn/40 bg-warn-soft px-3 py-2 text-sm text-warn">This run was made with engine {eng.version} ({eng.status}). It is replayed with that version.</p>}
      <p className="text-sm text-muted">The page below regenerates the run in your browser from its saved inputs. <a href={`/api/v1/runs/${run.id}/export?workspace=${slug}`} download className="text-accent underline">Download the event log as CSV</a>.</p>
      <Simulator
        mode="workspace" slug={slug} canWrite={can} verified defaultSeed={run.seed} heading="Run playback"
        initial={{ scenario: run.scenario_params, strategy: run.strategy_params, seed: run.seed, scenarioId: run.scenario_id ?? undefined, t }}
        actions={{ saveRun: saveRunAction.bind(null, slug), saveScenario: saveScenarioAction.bind(null, slug), saveStrategy: saveStrategyAction.bind(null, slug), share: shareAction.bind(null, slug), saveBatch: saveBatchAction.bind(null, slug), saveSweep: saveSweepAction.bind(null, slug) }}
      />
    </div>
  )
}
