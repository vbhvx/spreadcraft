import { Simulator } from '@/components/sim/simulator'
import type { SimulatorProps } from '@/components/sim/simulator'
import type { SimActions } from '@/components/sim/types'
import { STRATEGY_PRESETS, scenarioSchema } from '@/engine'
import type { Scenario } from '@/engine'

/** A runner anyone can use without an account: the scenario is fixed, the strategy and seed are yours. */
export function PublicRunner({ heading, scenario, seed, fork, actions }: { heading: string; scenario: Scenario; seed: number; fork: SimulatorProps['fork']; actions?: SimActions }) {
  return (
    <Simulator
      mode="public" defaultSeed={seed} heading={heading} lockScenario fork={fork} actions={actions}
      initial={{ scenario: scenarioSchema.parse(scenario), strategy: STRATEGY_PRESETS.baseline!, seed }}
    />
  )
}
