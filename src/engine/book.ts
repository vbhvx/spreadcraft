/**
 * Central limit order book for one binary market. Prices are integer ticks 1..99 (0.01 each). Each level is a FIFO queue, so
 * matching is price-time priority. Self-trade prevention cancels the resting order of the same owner instead of trading with it.
 */
export const MIN_TICK = 1
export const MAX_TICK = 99

export interface Order { id: number; owner: number; side: 1 | -1; price: number; size: number }
export interface Fill { restingId: number; restingOwner: number; takerOwner: number; takerSide: 1 | -1; price: number; size: number }
export interface Submit { fills: Fill[]; stpCancelled: Order[]; rested: Order | null }

export class Book {
  /** bids[p] and asks[p] hold the FIFO queue at price p. */
  private bids: Order[][] = Array.from({ length: 100 }, () => [])
  private asks: Order[][] = Array.from({ length: 100 }, () => [])
  private byId = new Map<number, Order>()

  /** Best bid price, or 0 if none. */
  bestBid(exclude?: number): number {
    for (let p = MAX_TICK; p >= MIN_TICK; p--) if (this.bids[p]!.some((o) => o.owner !== exclude)) return p
    return 0
  }

  /** Best ask price, or 100 if none. */
  bestAsk(exclude?: number): number {
    for (let p = MIN_TICK; p <= MAX_TICK; p++) if (this.asks[p]!.some((o) => o.owner !== exclude)) return p
    return 100
  }

  has(id: number): boolean {
    return this.byId.has(id)
  }
  get(id: number): Order | undefined {
    return this.byId.get(id)
  }

  /** Sum of resting size at a price on a side. */
  sizeAt(side: 1 | -1, price: number): number {
    return (side === 1 ? this.bids : this.asks)[price]!.reduce((a, o) => a + o.size, 0)
  }

  /** Size at a price that belongs to one owner (to mark the maker's own orders on the ladder). */
  ownerSizeAt(side: 1 | -1, price: number, owner: number): number {
    return (side === 1 ? this.bids : this.asks)[price]!.filter((o) => o.owner === owner).reduce((a, o) => a + o.size, 0)
  }

  ordersOf(owner: number): Order[] {
    return [...this.byId.values()].filter((o) => o.owner === owner)
  }

  cancel(id: number): Order | null {
    const o = this.byId.get(id)
    if (!o) return null
    const q = (o.side === 1 ? this.bids : this.asks)[o.price]!
    q.splice(q.indexOf(o), 1)
    this.byId.delete(id)
    return o
  }

  /**
   * Match against the opposite side while prices cross (and the limit allows), then rest the remainder unless `ioc`.
   * A buy at limit L takes asks priced at or below L; a sell at limit L takes bids at or above L.
   */
  submit(order: Order, opts: { ioc?: boolean } = {}): Submit {
    const fills: Fill[] = []
    const stpCancelled: Order[] = []
    let left = order.size
    const buy = order.side === 1
    const levels = buy ? this.asks : this.bids
    let p = buy ? MIN_TICK : MAX_TICK
    while (left > 0 && (buy ? p <= order.price && p <= MAX_TICK : p >= order.price && p >= MIN_TICK)) {
      const q = levels[p]!
      while (left > 0 && q.length) {
        const r = q[0]!
        if (r.owner === order.owner) {
          q.shift()
          this.byId.delete(r.id)
          stpCancelled.push(r)
          continue
        }
        const n = Math.min(left, r.size)
        fills.push({ restingId: r.id, restingOwner: r.owner, takerOwner: order.owner, takerSide: order.side, price: p, size: n })
        r.size -= n
        left -= n
        if (r.size === 0) {
          q.shift()
          this.byId.delete(r.id)
        }
      }
      p += buy ? 1 : -1
    }
    let rested: Order | null = null
    if (left > 0 && !opts.ioc) {
      rested = { ...order, size: left }
      ;(buy ? this.bids : this.asks)[order.price]!.push(rested)
      this.byId.set(rested.id, rested)
    }
    return { fills, stpCancelled, rested }
  }

  /** Aggregated ladder, best first. */
  ladder(levels = 8): { bids: Array<[number, number]>; asks: Array<[number, number]> } {
    const bids: Array<[number, number]> = []
    const asks: Array<[number, number]> = []
    for (let p = MAX_TICK; p >= MIN_TICK && bids.length < levels; p--) {
      const s = this.sizeAt(1, p)
      if (s) bids.push([p, s])
    }
    for (let p = MIN_TICK; p <= MAX_TICK && asks.length < levels; p++) {
      const s = this.sizeAt(-1, p)
      if (s) asks.push([p, s])
    }
    return { bids, asks }
  }

  /** True when no bid price is at or above an ask price: the book is never crossed after a submit. */
  isUncrossed(): boolean {
    return this.bestBid() < this.bestAsk()
  }
}
