import type { Strategy } from './params'

export interface QuoteInput {
  /** The maker's estimate of the probability, in ticks (0 to 100, fractional allowed). */
  fair: number
  /** Net YES shares held; negative is short. */
  inventory: number
  /** Average entry price of the open position, in ticks. */
  avgEntry: number
  /** Share of the horizon elapsed, 0 to 1. */
  elapsed: number
  /** Recent mid-price movement per second, in ticks (EWMA of absolute changes). */
  sigma: number
  /** Best bid and ask posted by others, so the maker never crosses the book. 0 and 100 mean none. */
  foreignBid: number
  foreignAsk: number
}
export interface Level { price: number; size: number }
export interface Quotes { bids: Level[]; asks: Level[]; reservation: number; halfSpread: number }

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))

/** Worst-case loss, in cents, of holding `inventory` shares bought (or sold) at `avgEntry`. */
export function positionExposure(inventory: number, avgEntry: number): number {
  return inventory > 0 ? inventory * avgEntry : inventory < 0 ? -inventory * (100 - avgEntry) : 0
}

/**
 * The quote rule (documented in /docs/quote-model):
 *   q  = inventory / maxInventory, clamped to [-1, 1]
 *   M  = 1 + terminalWiden * clamp((elapsed - 0.8) / 0.2, 0, 1)
 *   h  = baseSpread / 2 * M + 0.5 * riskAversion * sigma            (half-spread, ticks)
 *   r  = fair - riskAversion * q * baseSpread / 2                   (reservation price)
 *   bid = floor(r - h), ask = ceil(r + h), then clamped to 1..99, kept one tick apart, and kept off the other side of the book.
 * Sizes: the side that would grow the position is scaled by (1 - |q|) and is zero at the cap; headroom to maxInventory and to
 * maxExposure also limits it. The fixed-spread kind ignores skew, volatility and widening.
 */
export function computeQuotes(s: Strategy, x: QuoteInput): Quotes {
  if (s.kind === 'idle') return { bids: [], asks: [], reservation: x.fair, halfSpread: 0 }
  const fixed = s.kind === 'fixed_spread'
  const qn = clamp(x.inventory / s.maxInventory, -1, 1)
  const wide = fixed ? 1 : 1 + s.terminalWiden * clamp((x.elapsed - 0.8) / 0.2, 0, 1)
  const gamma = fixed ? 0 : s.riskAversion
  const h = (s.baseSpreadTicks / 2) * wide + 0.5 * gamma * (fixed ? 0 : x.sigma)
  const r = x.fair - gamma * qn * (s.baseSpreadTicks / 2)
  let bid = Math.floor(r - h)
  let ask = Math.ceil(r + h)
  // Post-only: slide off any order from other traders so this maker never trades against the crowd by accident.
  if (x.foreignAsk < 100) bid = Math.min(bid, x.foreignAsk - 1)
  if (x.foreignBid > 0) ask = Math.max(ask, x.foreignBid + 1)
  bid = clamp(bid, 1, 98)
  ask = clamp(ask, 2, 99)
  if (ask <= bid) {
    if (bid >= 98) bid = ask - 1
    else ask = bid + 1
  }
  const levels = s.kind === 'ladder' ? s.ladderLevels : 1
  const gap = s.ladderGapTicks
  const maxExp = s.maxExposure * 100
  let expo = positionExposure(x.inventory, x.avgEntry)
  const side = (dir: 1 | -1): Level[] => {
    const out: Level[] = []
    // Shares this side may still add before the inventory cap.
    let headroom = dir === 1 ? s.maxInventory - x.inventory : s.maxInventory + x.inventory
    const growing = dir === 1 ? x.inventory >= 0 : x.inventory <= 0
    const scale = growing ? 1 - Math.abs(qn) : 1
    for (let k = 0; k < levels; k++) {
      const price = dir === 1 ? bid - k * gap : ask + k * gap
      if (price < 1 || price > 99) break
      let size = Math.round(s.quoteSize * scale)
      size = Math.min(size, Math.max(0, headroom))
      if (growing) {
        const unit = dir === 1 ? price : 100 - price
        size = Math.min(size, Math.max(0, Math.floor((maxExp - expo) / unit)))
        expo += size * unit
      }
      headroom -= size
      if (size > 0) out.push({ price, size })
    }
    return out
  }
  return { bids: side(1), asks: side(-1), reservation: r, halfSpread: h }
}
