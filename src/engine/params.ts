import { z } from 'zod'

export const ENGINE_VERSION = '1.0.0'

const num = (min: number, max: number) => z.number().finite().min(min).max(max)
const int = (min: number, max: number) => z.number().int().min(min).max(max)

export const EVENT_TYPES = ['election', 'sports', 'economics', 'weather', 'technology'] as const

/** A market scenario: everything except the seed and the strategy. All times are simulated seconds, never the wall clock. */
export const scenarioSchema = z.object({
  title: z.string().trim().min(1).max(80).default('Untitled scenario'),
  eventType: z.enum(EVENT_TYPES).default('economics'),
  horizonSec: int(60, 86_400).default(3600),
  latent: z.object({
    p0: num(0.05, 0.95).default(0.5),
    /** Logit drift per simulated hour. */
    driftPerHour: num(-4, 4).default(0),
    /** Logit volatility per square-root hour. */
    volPerSqrtHour: num(0, 4).default(0.8),
    jumpsPerHour: num(0, 30).default(1),
    jumpSize: num(0, 3).default(0.6),
    /** 0 to 1: in the last 20% of the horizon the latent probability is pulled toward the outcome the seeded draw will give. */
    convergence: num(0, 1).default(0.5),
  }).default({ p0: 0.5, driftPerHour: 0, volPerSqrtHour: 0.8, jumpsPerHour: 1, jumpSize: 0.6, convergence: 0.5 }),
  traders: z.object({
    informed: z.object({ ratePerMin: num(0, 60).default(3), signalNoise: num(0, 0.3).default(0.03), thresholdTicks: num(0, 20).default(2), maxSize: int(1, 500).default(20) }).default({ ratePerMin: 3, signalNoise: 0.03, thresholdTicks: 2, maxSize: 20 }),
    noise: z.object({ ratePerMin: num(0, 120).default(9), meanSize: int(1, 200).default(8) }).default({ ratePerMin: 9, meanSize: 8 }),
    momentum: z.object({ ratePerMin: num(0, 60).default(2), lookback: int(1, 20).default(5), thresholdTicks: num(0, 20).default(2), size: int(1, 200).default(10) }).default({ ratePerMin: 2, lookback: 5, thresholdTicks: 2, size: 10 }),
  }).default({
    informed: { ratePerMin: 3, signalNoise: 0.03, thresholdTicks: 2, maxSize: 20 },
    noise: { ratePerMin: 9, meanSize: 8 },
    momentum: { ratePerMin: 2, lookback: 5, thresholdTicks: 2, size: 10 },
  }),
  fees: z.object({
    /** Fee the taker pays, in basis points of notional. The default is 1%. */
    takerBps: int(0, 500).default(100),
    /** Rebate the maker earns on resting liquidity that gets hit, in basis points of notional. */
    makerRebateBps: int(0, 200).default(0),
  }).default({ takerBps: 100, makerRebateBps: 0 }),
  /** The maker's starting simulated cash, in whole dollars. */
  bankroll: int(10, 1_000_000).default(1000),
})
export type Scenario = z.infer<typeof scenarioSchema>

export const STRATEGY_KINDS = ['inventory_skew', 'fixed_spread', 'ladder', 'idle'] as const

export const strategySchema = z.object({
  kind: z.enum(STRATEGY_KINDS).default('inventory_skew'),
  /** Full spread between bid and ask before skew and widening, in ticks of 0.01. */
  baseSpreadTicks: int(1, 40).default(2),
  /** How hard inventory pushes the quotes: 0 ignores inventory. */
  riskAversion: num(0, 5).default(0.2),
  quoteSize: int(1, 1000).default(10),
  /** Largest net YES position either way, in shares. */
  maxInventory: int(1, 5000).default(100),
  /** Largest worst-case loss of the position plus resting orders, in dollars. */
  maxExposure: int(1, 1_000_000).default(500),
  /** Requote only when a quote would move at least this many ticks. */
  requoteThresholdTicks: int(1, 10).default(1),
  requoteIntervalSec: int(1, 120).default(5),
  /** Extra widening near resolution: the half-spread is multiplied by 1 + this at the very end. */
  terminalWiden: num(0, 4).default(1),
  /** Ladder only: levels per side and the gap between them in ticks. */
  ladderLevels: int(1, 5).default(3),
  ladderGapTicks: int(1, 10).default(2),
  /** Kill switches, in dollars; 0 turns one off. Either one stops quoting for the rest of the run. */
  killDrawdown: int(0, 1_000_000).default(0),
  killLoss: int(0, 1_000_000).default(0),
})
export type Strategy = z.infer<typeof strategySchema>

export const runInputSchema = z.object({ scenario: scenarioSchema, strategy: strategySchema, seed: int(0, 2_147_483_647) })
export type RunInput = z.infer<typeof runInputSchema>

export const defaultScenario = (): Scenario => scenarioSchema.parse({})
export const defaultStrategy = (): Strategy => strategySchema.parse({})

/** Tuned so a tight baseline maker loses to informed flow, which is what the tutorial shows. */
export const SCENARIO_PRESETS: Record<string, Scenario> = {
  quiet: scenarioSchema.parse({ title: 'Quiet market', latent: { p0: 0.5, volPerSqrtHour: 0.3, jumpsPerHour: 0 }, traders: { informed: { ratePerMin: 0.5 }, noise: { ratePerMin: 10 } } }),
  toxic: scenarioSchema.parse({ title: 'Toxic flow', eventType: 'election', latent: { p0: 0.45, volPerSqrtHour: 1.1, jumpsPerHour: 2 }, traders: { informed: { ratePerMin: 12, maxSize: 30 }, noise: { ratePerMin: 6 } } }),
  newsy: scenarioSchema.parse({ title: 'Newsy event', eventType: 'sports', latent: { p0: 0.55, volPerSqrtHour: 0.7, jumpsPerHour: 8, jumpSize: 0.9 } }),
  baseline: scenarioSchema.parse({ title: 'Baseline: informed traders about', eventType: 'economics', traders: { informed: { ratePerMin: 8 } } }),
}

export const STRATEGY_PRESETS: Record<string, Strategy> = {
  baseline: strategySchema.parse({}),
  wide: strategySchema.parse({ baseSpreadTicks: 8, riskAversion: 1 }),
  fixed: strategySchema.parse({ kind: 'fixed_spread', baseSpreadTicks: 4, riskAversion: 0 }),
  ladder: strategySchema.parse({ kind: 'ladder', baseSpreadTicks: 4, riskAversion: 0.5, quoteSize: 6 }),
}
