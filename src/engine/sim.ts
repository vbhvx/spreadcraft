/**
 * Discrete-event simulation of one binary market. Time is simulated milliseconds. Events sit in a binary heap ordered by
 * (time, sequence), so ties break the same way every run. The same scenario, strategy, seed and engine version always
 * produce the same event log and the same hash.
 */
import { Book } from './book'
import type { Fill, Order } from './book'
import { Ledger } from './accounting'
import { computeQuotes } from './quote'
import type { Level } from './quote'
import { ENGINE_VERSION, runInputSchema } from './params'
import type { RunInput, Scenario, Strategy } from './params'
import { Rng, STREAM, hash53 } from './rng'

export const AGENT = { maker: 0, informed: 1, noise: 2, momentum: 3, background: 4, system: 5 } as const
export const KIND = { place: 0, cancel: 1, trade: 2, reject: 3, halt: 4, resolve: 5, news: 6, stp: 7 } as const
export const AGENT_NAMES = ['maker', 'informed', 'noise', 'momentum', 'background', 'system']
export const KIND_NAMES = ['place', 'cancel', 'trade', 'reject', 'halt', 'resolve', 'news', 'stp']
/** Columns of the flat event array: time (ms), kind, side, price, size, order id, agent, aux. */
export const COLS = 8

export interface Series {
  /** One sample at t = 0, 1 s, 2 s, ... Probabilities are in 1/10000, money in cents, mid in ticks. */
  p: number[]; mid: number[]; bid: number[]; ask: number[]; inv: number[]; cash: number[]; equity: number[]; realised: number[]; unrealised: number[]
}

export interface Summary {
  pnl: { total: number; spreadCapture: number; inventory: number; settlement: number; fees: number; realised: number; unrealisedBeforeSettle: number }
  inventory: { max: number; avg: number; final: number }
  fills: { count: number; buyVolume: number; sellVolume: number }
  adverse: { ticks1s: number; ticks10s: number; ticks60s: number; bps10s: number }
  maxDrawdown: number
  sharpeLike: number
  quoteUptimePct: number
  exposureMax: number
  rejects: number
  halted: null | { atMs: number; reason: 'loss' | 'drawdown' }
  outcome: 0 | 1
  finalProbability: number
  startCash: number
  endCash: number
}

export interface RunResult {
  engineVersion: string
  seed: number
  horizonMs: number
  events: number[]
  series: Series
  summary: Summary
  hash: string
}

interface Ev { t: number; seq: number; type: 'tick' | 'news' | 'informed' | 'noise' | 'momentum' | 'bg' | 'mquote' }

class Heap {
  private a: Ev[] = []
  private less(i: number, j: number) {
    const x = this.a[i]!
    const y = this.a[j]!
    return x.t < y.t || (x.t === y.t && x.seq < y.seq)
  }
  push(e: Ev): void {
    this.a.push(e)
    let i = this.a.length - 1
    while (i > 0) {
      const p = (i - 1) >> 1
      if (!this.less(i, p)) break
      ;[this.a[i], this.a[p]] = [this.a[p]!, this.a[i]!]
      i = p
    }
  }
  pop(): Ev | undefined {
    const top = this.a[0]
    const last = this.a.pop()
    if (this.a.length && last) {
      this.a[0] = last
      let i = 0
      for (;;) {
        const l = 2 * i + 1
        const r = l + 1
        let m = i
        if (l < this.a.length && this.less(l, m)) m = l
        if (r < this.a.length && this.less(r, m)) m = r
        if (m === i) break
        ;[this.a[i], this.a[m]] = [this.a[m]!, this.a[i]!]
        i = m
      }
    }
    return top
  }
  get size() { return this.a.length }
}

const sigmoid = (x: number) => 1 / (1 + Math.exp(-x))
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))
const BG_OFFSETS = [6, 8, 10]
const BG_SIZE = 25
export const REJECT_COLLATERAL = 1

export function runSimulation(rawInput: RunInput, opts: { log?: boolean } = {}): RunResult {
  const input = runInputSchema.parse(rawInput)
  return simulate(input.scenario, input.strategy, input.seed, opts.log !== false)
}

function simulate(sc: Scenario, st: Strategy, seed: number, log: boolean): RunResult {
  const H = sc.horizonSec * 1000
  const rngLatent = new Rng(seed, STREAM.latent)
  const rngNews = new Rng(seed, STREAM.news)
  const rngInf = new Rng(seed, STREAM.informed)
  const rngNoise = new Rng(seed, STREAM.noise)
  const rngMom = new Rng(seed, STREAM.momentum)
  const rngRes = new Rng(seed, STREAM.resolution)
  const resolutionDraw = rngRes.uniform()

  const book = new Book()
  const heap = new Heap()
  let seq = 0
  const at = (t: number, type: Ev['type']) => heap.push({ t, seq: seq++, type })
  const events: number[] = []
  const row = (t: number, kind: number, side: number, price: number, size: number, id: number, agent: number, aux = 0) => {
    if (log) events.push(t, kind, side, price, size, id, agent, aux)
  }

  let x = Math.log(sc.latent.p0 / (1 - sc.latent.p0))
  let p = sigmoid(x)
  let nextId = 1
  let lastTrade = Math.round(sc.latent.p0 * 100)
  let fairEwma = lastTrade
  let mid = lastTrade
  let prevSampleMid = mid
  let sigma = 0
  const ledger = new Ledger(sc.bankroll * 100, mid)
  const startEquity = ledger.startCash
  let peak = startEquity
  let maxDd = 0
  let halted: Summary['halted'] = null
  let uptimeMs = 0
  let lastT = 0
  let lastQuoteT = -1e9
  let rejects = 0
  let exposureMax = 0
  let fillCount = 0
  let buyVol = 0
  let sellVol = 0
  const fillLog: Array<{ t: number; side: 1 | -1; mid: number; size: number }> = []
  const mids10: number[] = [mid]
  const series: Series = { p: [], mid: [], bid: [], ask: [], inv: [], cash: [], equity: [], realised: [], unrealised: [] }
  let maxInv = 0

  const makerOrders = () => book.ordersOf(AGENT.maker)
  const bothQuoted = () => { const o = makerOrders(); return o.some((a) => a.side === 1) && o.some((a) => a.side === -1) }

  function currentMid(): number {
    const bb = book.bestBid()
    const ba = book.bestAsk()
    if (bb > 0 && ba < 100) mid = (bb + ba) / 2
    return mid
  }

  function sample(t: number) {
    const m = currentMid()
    const mo = makerOrders()
    const bb = mo.filter((o) => o.side === 1).reduce((a, o) => Math.max(a, o.price), 0)
    const aa = mo.filter((o) => o.side === -1).reduce((a, o) => (a === 0 ? o.price : Math.min(a, o.price)), 0)
    series.p.push(Math.round(p * 10000))
    series.mid.push(m)
    series.bid.push(bb)
    series.ask.push(aa)
    series.inv.push(ledger.q)
    series.cash.push(ledger.cash)
    series.equity.push(ledger.equity(m))
    series.realised.push(ledger.realised)
    series.unrealised.push(ledger.unrealised(m))
    void t
  }

  function trackRisk() {
    const e = ledger.equity(mid)
    if (e > peak) peak = e
    maxDd = Math.max(maxDd, peak - e)
    maxInv = Math.max(maxInv, Math.abs(ledger.q))
    exposureMax = Math.max(exposureMax, ledger.exposure())
  }

  function checkKill(t: number) {
    if (halted || st.kind === 'idle') return
    const e = ledger.equity(mid)
    const loss = startEquity - e
    const dd = peak - e
    let reason: 'loss' | 'drawdown' | null = null
    if (st.killLoss > 0 && loss >= st.killLoss * 100) reason = 'loss'
    else if (st.killDrawdown > 0 && dd >= st.killDrawdown * 100) reason = 'drawdown'
    if (!reason) return
    halted = { atMs: t, reason }
    row(t, KIND.halt, 0, 0, 0, 0, AGENT.maker, reason === 'loss' ? 1 : 2)
    for (const o of makerOrders()) {
      book.cancel(o.id)
      row(t, KIND.cancel, o.side, o.price, o.size, o.id, AGENT.maker)
    }
  }

  /** Funds the maker still has free after reserving for open orders and for short positions. */
  function freeCollateral(excludeId = 0): number {
    let free = ledger.cash - 100 * Math.max(-ledger.q, 0)
    let askTotal = 0
    for (const o of makerOrders()) {
      if (o.id === excludeId) continue
      if (o.side === 1) free -= o.price * o.size
      else {
        const covered = Math.max(0, Math.min(o.size, Math.max(ledger.q, 0) - askTotal))
        askTotal += o.size
        free -= (100 - o.price) * (o.size - covered)
      }
    }
    return free
  }

  function collateralFor(side: 1 | -1, price: number, size: number): number {
    if (side === 1) return price * size
    const askTotal = makerOrders().filter((o) => o.side === -1).reduce((a, o) => a + o.size, 0)
    const covered = Math.max(0, Math.min(size, Math.max(ledger.q, 0) - askTotal))
    return (100 - price) * (size - covered)
  }

  function applyFills(t: number, fills: Fill[], stp: Order[]) {
    for (const o of stp) row(t, KIND.stp, o.side, o.price, o.size, o.id, o.owner)
    let makerHit = false
    for (const f of fills) {
      const refMid = mid
      row(t, KIND.trade, f.takerSide, f.price, f.size, f.restingId, f.takerOwner, f.restingOwner)
      lastTrade = f.price
      fairEwma += 0.25 * (f.price - fairEwma)
      if (f.restingOwner === AGENT.maker) {
        makerHit = true
        const side = (-f.takerSide) as 1 | -1
        const rebate = Math.floor((f.price * f.size * sc.fees.makerRebateBps) / 10000)
        ledger.fill(side, f.price, f.size, refMid, rebate)
        fillCount++
        if (side === 1) buyVol += f.size
        else sellVol += f.size
        fillLog.push({ t, side, mid: refMid, size: f.size })
      }
    }
    const m = currentMid()
    ledger.mark(m)
    trackRisk()
    if (makerHit) {
      checkKill(t)
      requote(t, 'fill')
    }
  }

  function placeMaker(t: number, side: 1 | -1, lvl: Level) {
    const id = nextId++
    const need = collateralFor(side, lvl.price, lvl.size)
    if (need > freeCollateral()) {
      rejects++
      row(t, KIND.reject, side, lvl.price, lvl.size, id, AGENT.maker, REJECT_COLLATERAL)
      return
    }
    const res = book.submit({ id, owner: AGENT.maker, side, price: lvl.price, size: lvl.size })
    if (res.rested) row(t, KIND.place, side, lvl.price, res.rested.size, id, AGENT.maker)
    if (res.fills.length || res.stpCancelled.length) applyFills(t, res.fills, res.stpCancelled)
  }

  function cancelMaker(t: number, o: Order) {
    book.cancel(o.id)
    row(t, KIND.cancel, o.side, o.price, o.size, o.id, AGENT.maker)
  }

  function requote(t: number, reason: 'timer' | 'fill' | 'tick') {
    if (halted || st.kind === 'idle') return
    if (reason !== 'fill' && t - lastQuoteT < 250) return
    const m = currentMid()
    const fb = book.bestBid(AGENT.maker)
    const fa = book.bestAsk(AGENT.maker)
    const foreignMid = fb > 0 && fa < 100 ? (fb + fa) / 2 : fairEwma
    const fair = 0.5 * fairEwma + 0.5 * foreignMid
    const q = computeQuotes(st, { fair, inventory: ledger.q, avgEntry: ledger.avg, elapsed: t / H, sigma, foreignBid: fb, foreignAsk: fa })
    void m
    const have = makerOrders()
    for (const dir of [1, -1] as const) {
      const want = dir === 1 ? q.bids : q.asks
      const cur = have.filter((o) => o.side === dir).sort((a, b) => (dir === 1 ? b.price - a.price : a.price - b.price))
      const same = want.length === cur.length && want.every((w, i) => Math.abs(w.price - cur[i]!.price) < st.requoteThresholdTicks && w.size === cur[i]!.size)
      if (same) continue
      // Keep a quote whose price is inside the threshold but only its size differs? No: the size is part of the quote; replace it.
      for (const o of cur) cancelMaker(t, o)
      for (const lvl of want) placeMaker(t, dir, lvl)
      lastQuoteT = t
    }
  }

  function refreshBackground(t: number) {
    const ref = clamp(Math.round(lastTrade), 12, 88)
    const want = new Map<string, number>()
    for (const o of BG_OFFSETS) { want.set(`1:${ref - o}`, BG_SIZE); want.set(`-1:${ref + o}`, BG_SIZE) }
    for (const o of book.ordersOf(AGENT.background)) {
      const key = `${o.side}:${o.price}`
      if (want.get(key) === o.size) { want.delete(key); continue }
      book.cancel(o.id)
      row(t, KIND.cancel, o.side, o.price, o.size, o.id, AGENT.background)
    }
    for (const [key] of want) {
      const [s, pr] = key.split(':').map(Number) as [1 | -1, number]
      const id = nextId++
      const res = book.submit({ id, owner: AGENT.background, side: s, price: pr, size: BG_SIZE })
      if (res.rested) row(t, KIND.place, s, pr, res.rested.size, id, AGENT.background)
      if (res.fills.length || res.stpCancelled.length) applyFills(t, res.fills, res.stpCancelled)
    }
  }

  function take(t: number, owner: number, side: 1 | -1, limit: number, size: number) {
    if (size <= 0) return
    const res = book.submit({ id: nextId++, owner, side, price: clamp(limit, 1, 99), size }, { ioc: true })
    if (res.fills.length || res.stpCancelled.length) applyFills(t, res.fills, res.stpCancelled)
  }

  const feeTicks = (price: number) => (price * sc.fees.takerBps) / 10000

  function informedArrives(t: number) {
    const tr = sc.traders.informed
    const signal = (p + tr.signalNoise * rngInf.normal()) * 100
    const ba = book.bestAsk()
    const bb = book.bestBid()
    const buyEdge = ba < 100 ? signal - ba - feeTicks(ba) : -Infinity
    const sellEdge = bb > 0 ? bb - signal - feeTicks(bb) : -Infinity
    const edge = Math.max(buyEdge, sellEdge)
    if (edge < tr.thresholdTicks) return
    const size = clamp(Math.round(edge * 2), 1, tr.maxSize)
    if (buyEdge >= sellEdge) take(t, AGENT.informed, 1, Math.floor(signal - tr.thresholdTicks - feeTicks(ba)), size)
    else take(t, AGENT.informed, -1, Math.ceil(signal + tr.thresholdTicks + feeTicks(bb)), size)
  }

  function noiseArrives(t: number) {
    const tr = sc.traders.noise
    const side: 1 | -1 = rngNoise.uniform() < 0.5 ? 1 : -1
    const size = Math.max(1, Math.round(tr.meanSize * Math.exp(0.5 * rngNoise.normal() - 0.125)))
    take(t, AGENT.noise, side, Math.round(mid + side * 15), size)
  }

  function momentumArrives(t: number) {
    const tr = sc.traders.momentum
    const n = mids10.length
    if (n <= tr.lookback) return
    const move = mids10[n - 1]! - mids10[n - 1 - tr.lookback]!
    if (Math.abs(move) < tr.thresholdTicks) return
    const side: 1 | -1 = move > 0 ? 1 : -1
    take(t, AGENT.momentum, side, Math.round(mid + side * 15), tr.size)
  }

  const rate = (perMin: number) => perMin / 60000 // per ms
  function scheduleArrival(t: number, type: 'informed' | 'noise' | 'momentum', perMin: number, rng: Rng) {
    if (perMin <= 0) return
    at(t + Math.max(1, Math.ceil(rng.exp(rate(perMin)))), type)
  }

  // t = 0: background liquidity, first quotes, first samples, first arrivals.
  refreshBackground(0)
  requote(0, 'timer')
  currentMid()
  ledger.mark(mid)
  sample(0)
  at(1000, 'tick')
  at(30_000, 'bg')
  if (st.kind !== 'idle') at(st.requoteIntervalSec * 1000, 'mquote')
  if (sc.latent.jumpsPerHour > 0) at(Math.max(1, Math.ceil(rngNews.exp(sc.latent.jumpsPerHour / 3_600_000))), 'news')
  scheduleArrival(0, 'informed', sc.traders.informed.ratePerMin, rngInf)
  scheduleArrival(0, 'noise', sc.traders.noise.ratePerMin, rngNoise)
  scheduleArrival(0, 'momentum', sc.traders.momentum.ratePerMin, rngMom)

  for (;;) {
    const ev = heap.pop()
    if (!ev || ev.t >= H) break
    const t = ev.t
    if (bothQuoted()) uptimeMs += t - lastT
    lastT = t
    switch (ev.type) {
      case 'tick': {
        const dh = 1 / 3600
        x += sc.latent.driftPerHour * dh + sc.latent.volPerSqrtHour * Math.sqrt(dh) * rngLatent.normal()
        if (t > 0.8 * H && sc.latent.convergence > 0) {
          const target = resolutionDraw < sigmoid(x) ? 5 : -5
          x += sc.latent.convergence * (target - x) * (1000 / (H - t + 1000))
        }
        x = clamp(x, -9, 9)
        p = sigmoid(x)
        const m = currentMid()
        sigma = 0.9 * sigma + 0.1 * Math.abs(m - prevSampleMid)
        prevSampleMid = m
        ledger.mark(m)
        if (t % 10_000 === 0) mids10.push(m)
        trackRisk()
        checkKill(t)
        requote(t, 'tick')
        sample(t)
        at(t + 1000, 'tick')
        break
      }
      case 'news': {
        const jump = sc.latent.jumpSize * rngNews.normal()
        x = clamp(x + jump, -9, 9)
        p = sigmoid(x)
        row(t, KIND.news, jump >= 0 ? 1 : -1, 0, 0, 0, AGENT.system, Math.round(jump * 1000))
        at(t + Math.max(1, Math.ceil(rngNews.exp(sc.latent.jumpsPerHour / 3_600_000))), 'news')
        break
      }
      case 'informed': informedArrives(t); scheduleArrival(t, 'informed', sc.traders.informed.ratePerMin, rngInf); break
      case 'noise': noiseArrives(t); scheduleArrival(t, 'noise', sc.traders.noise.ratePerMin, rngNoise); break
      case 'momentum': momentumArrives(t); scheduleArrival(t, 'momentum', sc.traders.momentum.ratePerMin, rngMom); break
      case 'bg': refreshBackground(t); at(t + 30_000, 'bg'); break
      case 'mquote': requote(t, 'timer'); at(t + st.requoteIntervalSec * 1000, 'mquote'); break
    }
  }

  // Horizon: stop quoting, resolve from the seeded draw, settle every position at 1 or 0.
  if (bothQuoted()) uptimeMs += H - lastT
  for (const o of makerOrders()) cancelMaker(H, o)
  const finalMid = currentMid()
  ledger.mark(finalMid)
  const unrealisedBefore = ledger.unrealised(finalMid)
  const finalInv = ledger.q
  const outcome: 0 | 1 = resolutionDraw < p ? 1 : 0
  trackRisk()
  ledger.settle(outcome, finalMid)
  row(H, KIND.resolve, 0, outcome * 100, 0, 0, AGENT.system, outcome)
  sample(H)
  peak = Math.max(peak, startEquity)
  maxDd = Math.max(maxDd, peak - ledger.cash)

  // Adverse selection: mid move against the maker after each fill, volume weighted.
  const last = series.mid.length - 1
  const adverse = (hMs: number) => {
    let num = 0
    let den = 0
    for (const f of fillLog) {
      const k = Math.min(last, Math.floor((f.t + hMs) / 1000))
      num += f.size * f.side * (f.mid - series.mid[k]!)
      den += f.size
    }
    return den ? num / den : 0
  }
  const a10 = adverse(10_000)
  const avgMidFill = fillLog.length ? fillLog.reduce((a, f) => a + f.mid * f.size, 0) / fillLog.reduce((a, f) => a + f.size, 0) : 50

  // Sharpe-like: mean over standard deviation of equity changes every 10 simulated seconds. Not annualised.
  const eq = series.equity.filter((_, i) => i % 10 === 0)
  const d = eq.slice(1).map((v, i) => v - eq[i]!)
  const mean = d.reduce((a, v) => a + v, 0) / Math.max(1, d.length)
  const sd = Math.sqrt(d.reduce((a, v) => a + (v - mean) ** 2, 0) / Math.max(1, d.length))

  const summary: Summary = {
    pnl: { total: ledger.totalPnl, spreadCapture: ledger.spread, inventory: ledger.inventoryPnl, settlement: ledger.settlementPnl, fees: ledger.rebates, realised: ledger.realised, unrealisedBeforeSettle: unrealisedBefore },
    inventory: { max: maxInv, avg: series.inv.reduce((a, v) => a + Math.abs(v), 0) / series.inv.length, final: finalInv },
    fills: { count: fillCount, buyVolume: buyVol, sellVolume: sellVol },
    adverse: { ticks1s: adverse(1000), ticks10s: a10, ticks60s: adverse(60_000), bps10s: (a10 / avgMidFill) * 10000 },
    maxDrawdown: maxDd,
    sharpeLike: sd > 0 ? mean / sd : 0,
    quoteUptimePct: (uptimeMs / H) * 100,
    exposureMax,
    rejects,
    halted,
    outcome,
    finalProbability: p,
    startCash: ledger.startCash,
    endCash: ledger.cash,
  }
  return { engineVersion: ENGINE_VERSION, seed, horizonMs: H, events, series, summary, hash: log ? hash53(events.join(',')) : '' }
}

/** Rebuild the order book as it stood after the first `count` events (for the ladder view while scrubbing). */
export function replayBook(events: number[], count: number): Book {
  const b = new Book()
  const n = Math.min(count, events.length / COLS)
  for (let i = 0; i < n; i++) {
    const o = i * COLS
    const kind = events[o + 1]!
    const side = events[o + 2] as 1 | -1
    const price = events[o + 3]!
    const size = events[o + 4]!
    const id = events[o + 5]!
    const agent = events[o + 6]!
    if (kind === KIND.place) b.submit({ id, owner: agent, side, price, size })
    else if (kind === KIND.cancel || kind === KIND.stp) b.cancel(id)
    else if (kind === KIND.trade) {
      const r = b.get(id)
      if (r) {
        r.size -= size
        if (r.size <= 0) b.cancel(id)
      }
    }
  }
  return b
}
