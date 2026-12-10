/** Plans drive pricing, billing and the quota meters. Billing is simulated: no money moves and nothing here is advice. */
export type PlanId = 'free' | 'pro' | 'team'

export interface Plan {
  id: PlanId
  name: string
  priceCents: number
  runsPerMonth: number
  batchSeedsPerMonth: number
  /** Most seeds in one batch. */
  batchMax: number
  /** Most simulations in one parameter sweep (cells times seeds). */
  sweepRuns: number
  scenarios: number
  strategies: number
  /** People a workspace can hold (the owner counts). */
  members: number
  /** API requests per UTC day, counted across the account's keys. */
  dailyRequests: number
  blurb: string
  features: string[]
}

export const PLANS: Record<PlanId, Plan> = {
  free: {
    id: 'free', name: 'Free', priceCents: 0, runsPerMonth: 60, batchSeedsPerMonth: 200, batchMax: 25, sweepRuns: 100, scenarios: 20, strategies: 20, members: 3, dailyRequests: 1_000,
    blurb: 'Everything you need to learn how a market maker survives.',
    features: ['60 saved runs a month', '200 batch seeds a month, 25 per batch', 'Sweeps up to 100 simulations', '20 scenarios and 20 strategies', '3 people per workspace', '1,000 API requests a day'],
  },
  pro: {
    id: 'pro', name: 'Pro', priceCents: 1200, runsPerMonth: 1_500, batchSeedsPerMonth: 5_000, batchMax: 100, sweepRuns: 400, scenarios: 200, strategies: 200, members: 10, dailyRequests: 20_000,
    blurb: 'For people who tune strategies across many seeds.',
    features: ['1,500 saved runs a month', '5,000 batch seeds a month, 100 per batch', 'Sweeps up to 400 simulations', '200 scenarios and 200 strategies', '10 people per workspace', '20,000 API requests a day'],
  },
  team: {
    id: 'team', name: 'Team', priceCents: 3900, runsPerMonth: 20_000, batchSeedsPerMonth: 50_000, batchMax: 200, sweepRuns: 1_000, scenarios: 2_000, strategies: 2_000, members: 50, dailyRequests: 100_000,
    blurb: 'For a class or a desk that shares scenarios and compares forks.',
    features: ['20,000 saved runs a month', '50,000 batch seeds a month, 200 per batch', 'Sweeps up to 1,000 simulations', '2,000 scenarios and 2,000 strategies', '50 people per workspace', '100,000 API requests a day'],
  },
}

export const PLAN_ORDER: PlanId[] = ['free', 'pro', 'team']
export const isPlanId = (s: unknown): s is PlanId => s === 'free' || s === 'pro' || s === 'team'
export const money = (cents: number): string => `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`

export type PlatformRole = 'member' | 'operator'
export type KeyScope = 'read' | 'run' | 'write'
export const KEY_SCOPES: KeyScope[] = ['read', 'run', 'write']

/**
 * What a caller must be allowed to do on a route.
 *   public    anyone, rate limited per client address
 *   read      a signed-in member, or a key with any scope: list and read inside the key's workspace
 *   run       a signed-in member, or a key with the run scope: run simulations, batches and sweeps
 *   write     a signed-in member, or a key with the write scope: create and change scenarios and strategies
 *   member    a signed-in member in a browser session only (keys never reach these: key management, sharing, account)
 *   operate   an operator in a browser session (curated library)
 * Workspace roles (viewer, member, admin, owner) are checked by the service on top of this.
 */
export type Action = 'public' | 'read' | 'run' | 'write' | 'member' | 'operate'
export const ACTIONS: Action[] = ['public', 'read', 'run', 'write', 'member', 'operate']

export const KEY_ALLOWS: Record<Action, KeyScope[] | null> = {
  public: ['read', 'run', 'write'], read: ['read', 'run', 'write'], run: ['run'], write: ['write'], member: null, operate: null,
}
export const roleCan = (role: PlatformRole, action: Action): boolean => (action === 'operate' ? role === 'operator' : true)

export const WS_ROLES = ['owner', 'admin', 'member', 'viewer'] as const
export type WsRole = (typeof WS_ROLES)[number]
/** viewer reads, member also runs and saves, admin also manages people and shares, owner also deletes. */
export const WS_RANK: Record<WsRole, number> = { viewer: 0, member: 1, admin: 2, owner: 3 }
