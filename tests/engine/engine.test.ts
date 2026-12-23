import { describe, expect, it } from 'vitest'
import * as fc from 'fast-check'
import {
  AGENT, Book, COLS, KIND, Ledger, Rng, STRATEGY_PRESETS, computeQuotes, defaultScenario, defaultStrategy, replayBook, runBatch, runSimulation, scenarioSchema, strategySchema,
} from '@/engine'
import type { QuoteInput } from '@/engine'

const strat = (o: Record<string, unknown> = {}) => strategySchema.parse(o)
const scen = (o: Record<string, unknown> = {}) => scenarioSchema.parse(o)
const qin = (o: Partial<QuoteInput> = {}): QuoteInput => ({ fair: 50, inventory: 0, avgEntry: 50, elapsed: 0, sigma: 0, foreignBid: 0, foreignAsk: 100, ...o })

describe('order book', () => {
  it('matches by price, then by arrival time', () => {
    const b = new Book()
    b.submit({ id: 1, owner: 10, side: -1, price: 52, size: 5 })
    b.submit({ id: 2, owner: 11, side: -1, price: 51, size: 5 })
    b.submit({ id: 3, owner: 12, side: -1, price: 51, size: 5 })
    const r = b.submit({ id: 4, owner: 20, side: 1, price: 52, size: 12 }, { ioc: true })
    // 51 first (id 2 then id 3, by time), then 52.
    expect(r.fills.map((f) => [f.restingId, f.price, f.size])).toEqual([[2, 51, 5], [3, 51, 5], [1, 52, 2]])
    expect(b.sizeAt(-1, 52)).toBe(3)
  })
  it('rests the unfilled part of a limit order and never leaves the book crossed', () => {
    const b = new Book()
    b.submit({ id: 1, owner: 1, side: -1, price: 55, size: 4 })
    const r = b.submit({ id: 2, owner: 2, side: 1, price: 56, size: 10 })
    expect(r.fills).toHaveLength(1)
    expect(r.rested?.size).toBe(6)
    expect(b.isUncrossed()).toBe(true)
  })
  it('stops a self-trade by cancelling the resting order of the same owner', () => {
    const b = new Book()
    b.submit({ id: 1, owner: 0, side: -1, price: 51, size: 5 })
    b.submit({ id: 2, owner: 7, side: -1, price: 52, size: 5 })
    const r = b.submit({ id: 3, owner: 0, side: 1, price: 52, size: 5 }, { ioc: true })
    expect(r.stpCancelled.map((o) => o.id)).toEqual([1])
    expect(r.fills.map((f) => f.restingOwner)).toEqual([7])
  })
  it('stays uncrossed under random order flow', () => {
    fc.assert(fc.property(fc.array(fc.record({ side: fc.constantFrom(1, -1), price: fc.integer({ min: 1, max: 99 }), size: fc.integer({ min: 1, max: 30 }), owner: fc.integer({ min: 0, max: 3 }) }), { maxLength: 80 }), (orders) => {
      const b = new Book()
      orders.forEach((o, i) => { b.submit({ id: i + 1, owner: o.owner, side: o.side as 1 | -1, price: o.price, size: o.size }); if (!b.isUncrossed()) throw new Error('crossed') })
      return true
    }))
  })
})

describe('quote rule, hand computed', () => {
  it('centres a 2-tick spread on fair value: bid 49, ask 51', () => {
    const q = computeQuotes(strat({ baseSpreadTicks: 2, riskAversion: 0.2, quoteSize: 10 }), qin())
    expect(q.bids).toEqual([{ price: 49, size: 10 }])
    expect(q.asks).toEqual([{ price: 51, size: 10 }])
  })
  it('skews against inventory: long 50 of 100, gamma 1, spread 8 => r = 48, h = 4, bid 44, ask 52, bid size halves', () => {
    const q = computeQuotes(strat({ baseSpreadTicks: 8, riskAversion: 1, quoteSize: 10, maxInventory: 100 }), qin({ inventory: 50 }))
    expect(q.reservation).toBe(48)
    expect(q.bids).toEqual([{ price: 44, size: 5 }])
    expect(q.asks).toEqual([{ price: 52, size: 10 }])
  })
  it('widens near resolution: at the very end the half-spread doubles (1 -> 2), giving 48 / 52', () => {
    const q = computeQuotes(strat({ baseSpreadTicks: 2, riskAversion: 0, terminalWiden: 1 }), qin({ elapsed: 1 }))
    expect([q.bids[0]!.price, q.asks[0]!.price]).toEqual([48, 52])
  })
  it('adds a volatility term: gamma 2, sigma 3 => h = 1 + 3 = 4, bid 46 ask 54', () => {
    const q = computeQuotes(strat({ baseSpreadTicks: 2, riskAversion: 2 }), qin({ sigma: 3 }))
    expect([q.bids[0]!.price, q.asks[0]!.price]).toEqual([46, 54])
  })
  it('quotes only the reducing side at the inventory cap', () => {
    const q = computeQuotes(strat({ maxInventory: 100 }), qin({ inventory: 100 }))
    expect(q.bids).toEqual([])
    expect(q.asks).toHaveLength(1)
  })
  it('clamps to the 1..99 grid and keeps one tick between the quotes', () => {
    const hi = computeQuotes(strat({ baseSpreadTicks: 2 }), qin({ fair: 99.4 }))
    expect(hi.asks[0]!.price).toBe(99)
    expect(hi.bids[0]!.price).toBeLessThan(hi.asks[0]!.price)
    const lo = computeQuotes(strat({ baseSpreadTicks: 2 }), qin({ fair: 0.3 }))
    expect(lo.bids[0]!.price).toBe(1)
    expect(lo.asks[0]!.price).toBeGreaterThan(1)
  })
  it('stays off the crowd: a foreign ask at 50 pushes the bid to 49 at most', () => {
    const q = computeQuotes(strat({ baseSpreadTicks: 2 }), qin({ fair: 52, foreignAsk: 50 }))
    expect(q.bids[0]!.price).toBeLessThanOrEqual(49)
  })
  it('limits the growing side by max exposure: $5 exposure at price 49 buys 10 shares (490c), not 11', () => {
    const q = computeQuotes(strat({ baseSpreadTicks: 2, quoteSize: 50, maxExposure: 5 }), qin())
    expect(q.bids[0]!.size).toBe(10)
  })
  it('a ladder posts levels spaced by the gap', () => {
    const q = computeQuotes(strat({ kind: 'ladder', baseSpreadTicks: 2, ladderLevels: 3, ladderGapTicks: 2, quoteSize: 4 }), qin())
    expect(q.bids.map((l) => l.price)).toEqual([49, 47, 45])
    expect(q.asks.map((l) => l.price)).toEqual([51, 53, 55])
  })
})

describe('ledger, hand computed', () => {
  it('buys 10 at 48 and sells 10 at 52 with mid 50: spread 40c each way, realised 40, flat', () => {
    const l = new Ledger(100_000, 50)
    l.fill(1, 48, 10, 50, 0)
    expect(l.cash).toBe(100_000 - 480)
    expect(l.q).toBe(10)
    l.fill(-1, 52, 10, 50, 0)
    expect(l.q).toBe(0)
    expect(l.cash).toBe(100_000 + 40)
    expect(l.spread).toBe(10 * 2 + 10 * 2)
    expect(l.realised).toBe(40)
  })
  it('marks inventory: long 10 bought at 48, mid moves 50 -> 46: inventory pnl -40, unrealised -20', () => {
    const l = new Ledger(100_000, 50)
    l.fill(1, 48, 10, 50, 0)
    l.mark(46)
    expect(l.inventoryPnl).toBe(-40)
    expect(l.unrealised(46)).toBe(-20)
    expect(l.equity(46)).toBe(100_000 - 480 + 460)
  })
  it('settles a short at NO and a long at YES, and the two views of profit agree', () => {
    const l = new Ledger(100_000, 50)
    l.fill(-1, 52, 10, 50, 0) // short 10 at 52
    l.mark(55)
    l.settle(0, 55)
    expect(l.cash).toBe(100_000 + 520)
    expect(l.totalPnl).toBe(520)
    expect(l.spread + l.inventoryPnl + l.settlementPnl + l.rebates).toBe(520)
    expect(l.realised).toBe(520)
    const m = new Ledger(100_000, 50)
    m.fill(-1, 52, 10, 50, 0)
    m.settle(1, 50)
    expect(m.totalPnl).toBe(520 - 1000)
  })
  it('flipping through zero resets the average entry to the flip price', () => {
    const l = new Ledger(100_000, 50)
    l.fill(1, 40, 10, 50, 0)
    l.fill(-1, 60, 15, 50, 0) // closes 10 at +20 each, opens short 5 at 60
    expect(l.realised).toBe(200)
    expect(l.q).toBe(-5)
    expect(l.avg).toBe(60)
    expect(l.exposure()).toBe(5 * 40)
  })
})

describe('determinism and streams', () => {
  it('same inputs give the same event log hash, different seeds differ', () => {
    const input = { scenario: defaultScenario(), strategy: defaultStrategy(), seed: 42 }
    const a = runSimulation(input)
    const b = runSimulation(input)
    expect(a.hash).toBe(b.hash)
    expect(a.events).toEqual(b.events)
    expect(runSimulation({ ...input, seed: 43 }).hash).not.toBe(a.hash)
  })
  it('a logged and an unlogged run agree on every number', () => {
    const input = { scenario: defaultScenario(), strategy: defaultStrategy(), seed: 7 }
    expect(runSimulation(input, { log: false }).summary).toEqual(runSimulation(input).summary)
  })
  it('golden: seed 42, default scenario, baseline strategy', () => {
    const r = runSimulation({ scenario: defaultScenario(), strategy: STRATEGY_PRESETS.baseline!, seed: 42 })
    expect({ hash: r.hash, events: r.events.length / COLS, pnl: r.summary.pnl.total, fills: r.summary.fills.count, outcome: r.summary.outcome }).toMatchInlineSnapshot(`
      {
        "events": 4722,
        "fills": 777,
        "hash": "1c0ee2b5922ebf",
        "outcome": 0,
        "pnl": -577,
      }
    `)
  })
  it('changing the trader population does not change the latent probability path (separate streams)', () => {
    const base = runSimulation({ scenario: defaultScenario(), strategy: defaultStrategy(), seed: 9 })
    const alt = runSimulation({ scenario: scen({ traders: { momentum: { ratePerMin: 30 }, informed: { ratePerMin: 9 } } }), strategy: defaultStrategy(), seed: 9 })
    expect(alt.series.p).toEqual(base.series.p)
    expect(alt.hash).not.toBe(base.hash)
  })
  it('streams are independent: stream 1 values do not depend on stream 2 being drawn', () => {
    const a = new Rng(5, 1)
    const b = new Rng(5, 1)
    new Rng(5, 2).uniform()
    expect([a.uniform(), a.uniform()]).toEqual([b.uniform(), b.uniform()])
  })
})

describe('rules hold on every run', () => {
  const inputs = fc.record({
    seed: fc.integer({ min: 0, max: 100_000 }),
    spread: fc.integer({ min: 1, max: 12 }),
    gamma: fc.double({ min: 0, max: 3, noNaN: true }),
    maxInv: fc.integer({ min: 5, max: 200 }),
    kind: fc.constantFrom('inventory_skew', 'fixed_spread', 'ladder'),
  })
  const mk = (i: { seed: number; spread: number; gamma: number; maxInv: number; kind: string }) => runSimulation({
    scenario: scen({ horizonSec: 600 }), strategy: strat({ kind: i.kind, baseSpreadTicks: i.spread, riskAversion: i.gamma, maxInventory: i.maxInv, quoteSize: 20 }), seed: i.seed,
  })
  it('prices sit on the tick grid, inventory never passes the cap, the two P&L views agree, positions settle to 1 or 0', () => {
    fc.assert(fc.property(inputs, (i) => {
      const r = mk(i)
      for (let k = 0; k < r.events.length; k += COLS) {
        const kind = r.events[k + 1]!
        const price = r.events[k + 3]!
        if (kind === KIND.place || kind === KIND.trade) if (!Number.isInteger(price) || price < 1 || price > 99) return false
      }
      if (Math.max(...r.series.inv.map(Math.abs)) > i.maxInv) return false
      const s = r.summary
      const decomposed = s.pnl.spreadCapture + s.pnl.inventory + s.pnl.settlement + s.pnl.fees
      if (Math.abs(decomposed - s.pnl.total) > 1e-6) return false
      if (Math.abs(s.pnl.realised + s.pnl.fees - s.pnl.total) > 1e-6) return false
      return s.outcome === 0 || s.outcome === 1
    }), { numRuns: 25 })
  })
  it("the maker's bid stays below its own ask and it never trades with itself", () => {
    fc.assert(fc.property(inputs, (i) => {
      const r = mk(i)
      for (let k = 0; k < r.series.bid.length; k++) if (r.series.bid[k]! > 0 && r.series.ask[k]! > 0 && r.series.bid[k]! >= r.series.ask[k]!) return false
      for (let k = 0; k < r.events.length; k += COLS) if (r.events[k + 1] === KIND.trade && r.events[k + 6] === AGENT.maker && r.events[k + 7] === AGENT.maker) return false
      return true
    }), { numRuns: 25 })
  })
  it('replaying the event log reproduces an uncrossed book', () => {
    const r = mk({ seed: 3, spread: 2, gamma: 0.2, maxInv: 100, kind: 'inventory_skew' })
    const n = r.events.length / COLS
    for (const k of [10, Math.floor(n / 3), Math.floor(n / 2), n]) expect(replayBook(r.events, k).isUncrossed()).toBe(true)
  })
})

describe('collateral', () => {
  it('rejects orders the bankroll cannot cover and records them', () => {
    const r = runSimulation({ scenario: scen({ bankroll: 10, horizonSec: 300 }), strategy: strat({ quoteSize: 100, baseSpreadTicks: 2 }), seed: 1 })
    expect(r.summary.rejects).toBeGreaterThan(0)
    expect(r.events.some((v, i) => i % COLS === 1 && v === KIND.reject)).toBe(true)
    expect(Math.min(...r.series.cash)).toBeGreaterThan(-1)
  })
  it('a funded maker is never rejected', () => {
    const r = runSimulation({ scenario: scen({ bankroll: 100_000, horizonSec: 300 }), strategy: strat({ quoteSize: 10 }), seed: 1 })
    expect(r.summary.rejects).toBe(0)
  })
})

describe('kill switch and idle baseline', () => {
  it('stops quoting after the loss limit and stays stopped', () => {
    const r = runSimulation({ scenario: scen({ traders: { informed: { ratePerMin: 20 } } }), strategy: strat({ killLoss: 1 }), seed: 4 })
    expect(r.summary.halted?.reason).toBe('loss')
    const k = Math.ceil(r.summary.halted!.atMs / 1000) + 1
    expect(r.series.bid.slice(k).every((v) => v === 0)).toBe(true)
  })
  it('an idle strategy never trades', () => {
    const r = runSimulation({ scenario: defaultScenario(), strategy: strat({ kind: 'idle' }), seed: 4 })
    expect(r.summary.fills.count).toBe(0)
    expect(r.summary.pnl.total).toBe(0)
  })
})

describe('statistical sanity (sanity checks, not calibration to real markets)', () => {
  const toxic = scen({ traders: { informed: { ratePerMin: 6 } } })
  it('a tight baseline maker loses to informed traders on average and a wide one does better', () => {
    const tight = runBatch(toxic, STRATEGY_PRESETS.baseline!, 100, 30).dist.mean
    const wide = runBatch(toxic, STRATEGY_PRESETS.wide!, 100, 30).dist.mean
    expect(tight).toBeLessThan(0)
    expect(wide).toBeGreaterThan(tight)
  })
  it('widening the spread lowers the fill count', () => {
    const fills = (spread: number) => runBatch(scen(), strat({ baseSpreadTicks: spread, riskAversion: 0 }), 200, 10).summaries.reduce((a, s) => a + s.fills.count, 0)
    expect(fills(2)).toBeGreaterThan(fills(6))
    expect(fills(6)).toBeGreaterThan(fills(12))
  })
  it('over many seeds the share of YES outcomes tracks the mean final probability', () => {
    const b = runBatch(scen({ horizonSec: 120, latent: { p0: 0.3 } }), strat({ kind: 'idle' }), 1000, 400)
    const yes = b.summaries.filter((s) => s.outcome === 1).length / 400
    const p = b.summaries.reduce((a, s) => a + s.finalProbability, 0) / 400
    expect(Math.abs(yes - p)).toBeLessThan(0.08)
  })
})
