/**
 * The maker's books. Cash is integer cents, a share pays 100 cents on YES and 0 on NO, and inventory is signed YES shares.
 * Two views of the same profit are kept and tested to agree:
 *   decomposition: spread capture + inventory mark-to-market + settlement + fees
 *   average cost:  realised + unrealised (+ fees)
 */
export class Ledger {
  cash: number
  q = 0
  avg = 0
  realised = 0
  rebates = 0
  spread = 0
  inventoryPnl = 0
  settlementPnl = 0
  private lastMark: number
  readonly startCash: number

  constructor(startCashCents: number, startMid: number) {
    this.cash = startCashCents
    this.startCash = startCashCents
    this.lastMark = startMid
  }

  /** Move the reference mid; the open position earns q * (change). */
  mark(mid: number): void {
    this.inventoryPnl += this.q * (mid - this.lastMark)
    this.lastMark = mid
  }

  /** The maker buys (side 1) or sells (side -1) `size` shares at `price` ticks while the mid was `refMid`. */
  fill(side: 1 | -1, price: number, size: number, refMid: number, rebateCents: number): void {
    this.mark(refMid)
    this.spread += side * size * (refMid - price)
    this.cash += -side * price * size + rebateCents
    this.rebates += rebateCents
    const q = this.q
    if (q === 0 || Math.sign(q) === side) {
      this.avg = (Math.abs(q) * this.avg + size * price) / (Math.abs(q) + size)
      this.q = q + side * size
    } else {
      const closing = Math.min(size, Math.abs(q))
      this.realised += closing * Math.sign(q) * (price - this.avg)
      this.q = q + side * size
      if (this.q === 0) this.avg = 0
      else if (Math.sign(this.q) === side) this.avg = price
    }
  }

  equity(mid: number): number {
    return this.cash + this.q * mid
  }
  unrealised(mid: number): number {
    return this.q === 0 ? 0 : this.q * (mid - this.avg)
  }
  /** Worst-case loss of the open position, in cents. */
  exposure(): number {
    return this.q > 0 ? this.q * this.avg : this.q < 0 ? -this.q * (100 - this.avg) : 0
  }

  /** At the horizon every share pays 100 (YES) or 0 (NO). */
  settle(yes: 0 | 1, mid: number): void {
    this.mark(mid)
    const payoff = 100 * yes
    this.settlementPnl = this.q * (payoff - mid)
    this.realised += this.q * (payoff - this.avg)
    this.cash += this.q * payoff
    this.q = 0
    this.avg = 0
  }

  get totalPnl(): number {
    return this.cash - this.startCash
  }
}
