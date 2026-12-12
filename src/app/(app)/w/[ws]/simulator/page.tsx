import { redirect } from 'next/navigation'
import { Simulator } from '@/components/sim/simulator'
import { requireWorkspace } from '@/server/session'
import { getScenario, getStrategy, listScenarios, listStrategies } from '@/server/sims'
import { defaultStrategy, scenarioSchema, strategySchema } from '@/engine'
import { SCENARIO_PRESETS } from '@/engine'
import { getLibraryItem } from '@/server/library'
import { WS_RANK } from '@/lib/plans'
import { saveBatchAction, saveRunAction, saveScenarioAction, saveStrategyAction, saveSweepAction, shareAction } from './actions'

export const metadata = { title: 'Simulator' }
export const dynamic = 'force-dynamic'

export default async function SimulatorPage({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ scenario?: string; strategy?: string; seed?: string; t?: string; lib?: string }> }) {
  const { viewer, ws } = await requireWorkspace((await params).ws)
  const sp = await searchParams
  const [scenarios, strategies] = await Promise.all([listScenarios(ws), listStrategies(ws)])
  // Without parameters: the last used pair is not tracked, so open the sample scenario and strategy.
  if (!sp.scenario && !sp.strategy && !sp.seed && !sp.t && !sp.lib) {
    const s = scenarios.find((x) => x.is_sample) ?? scenarios[0]
    const t = strategies.find((x) => x.is_sample) ?? strategies[0]
    if (s && t) redirect(`/w/${ws.slug}/simulator?scenario=${s.id}&strategy=${t.id}&seed=${s.seed}`)
  }
  const lib = sp.lib ? await getLibraryItem(sp.lib) : null
  const libScenario = lib?.kind === 'scenario' ? scenarioSchema.safeParse(lib.params) : null
  const sc = sp.scenario ? await getScenario(ws, sp.scenario).catch(() => null) : null
  const st = sp.strategy ? await getStrategy(ws, sp.strategy).catch(() => null) : null
  const seedRaw = Number(sp.seed)
  const seed = Number.isInteger(seedRaw) && seedRaw >= 0 && seedRaw <= 2_147_483_647 && sp.seed !== undefined ? seedRaw : (sc?.seed ?? lib?.seed ?? ws.default_seed)
  const t = sp.t !== undefined && /^\d+$/.test(sp.t) ? Number(sp.t) : undefined
  const canWrite = WS_RANK[ws.role] >= WS_RANK.member
  const slug = ws.slug
  return (
    <Simulator
      mode="workspace" syncUrl slug={slug} canWrite={canWrite} verified={!!viewer.user.email_verified_at} defaultSeed={ws.default_seed}
      scenarios={scenarios.map((s) => ({ id: s.id, name: s.name, params: s.params, seed: s.seed, version: s.version }))}
      strategies={strategies.map((s) => ({ id: s.id, name: s.name, params: s.params, version: s.current_version }))}
      initial={{ scenario: sc?.params ?? (libScenario?.success ? { ...libScenario.data, bankroll: libScenario.data.bankroll } : null) ?? scenarioSchema.parse({ ...SCENARIO_PRESETS.baseline, bankroll: ws.default_bankroll }), strategy: st?.strategy.params ?? strategySchema.parse(defaultStrategy()), seed, scenarioId: sc?.id, strategyId: st?.strategy.id, t }}
      actions={{
        saveRun: saveRunAction.bind(null, slug), saveScenario: saveScenarioAction.bind(null, slug), saveStrategy: saveStrategyAction.bind(null, slug),
        share: shareAction.bind(null, slug), saveBatch: saveBatchAction.bind(null, slug), saveSweep: saveSweepAction.bind(null, slug),
      }}
    />
  )
}
