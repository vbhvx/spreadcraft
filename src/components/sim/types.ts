import type { Scenario, Strategy } from '@/engine'

export type Res<T = object> = ({ ok: true } & T) | { ok?: false; error: string }

export interface SimInputs { scenario: Scenario; strategy: Strategy; seed: number; scenarioId?: string; strategyId?: string }
export interface SweepAxisInput { key: string; values: number[] }

/** Server actions the simulator calls. Each recomputes from the inputs on the server: numbers computed in the browser are never stored. */
export interface SimActions {
  saveRun: (i: SimInputs) => Promise<Res<{ id: string; cached: boolean }>>
  saveScenario: (i: { name: string; scenario: Scenario; seed: number; id?: string; version?: number }) => Promise<Res<{ id: string; version: number }>>
  saveStrategy: (i: { name: string; strategy: Strategy; id?: string; note?: string }) => Promise<Res<{ id: string; version: number }>>
  share: (scenarioId: string) => Promise<Res<{ shortId: string }>>
  saveBatch: (i: SimInputs & { n: number }) => Promise<Res<{ id: string }>>
  saveSweep: (i: SimInputs & { axes: SweepAxisInput[]; seedsPerCell: number }) => Promise<Res<{ id: string }>>
  fork?: (shortId: string) => Promise<Res<{ href: string }>>
}

export interface SavedScenario { id: string; name: string; params: Scenario; seed: number; version: number }
export interface SavedStrategy { id: string; name: string; params: Strategy; version: number }
