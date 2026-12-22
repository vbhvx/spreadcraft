import { AGENT, COLS, KIND, KIND_NAMES, AGENT_NAMES } from '@/engine'

export interface MakerFill { idx: number; t: number; side: 1 | -1; price: number; size: number }

/** The maker's own fills (side is the maker's: 1 bought, -1 sold). */
export function makerFills(events: number[]): MakerFill[] {
  const out: MakerFill[] = []
  for (let i = 0; i < events.length; i += COLS) {
    if (events[i + 1] === KIND.trade && events[i + 7] === AGENT.maker) {
      out.push({ idx: i / COLS, t: events[i]!, side: (-events[i + 2]!) as 1 | -1, price: events[i + 3]!, size: events[i + 4]! })
    }
  }
  return out
}

/** How many events happened at or before `ms`. Events are in time order, so this is a binary search. */
export function countAt(events: number[], ms: number): number {
  let lo = 0
  let hi = events.length / COLS
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (events[mid * COLS]! <= ms) lo = mid + 1
    else hi = mid
  }
  return lo
}

export const mmss = (ms: number): string => {
  const s = Math.floor(ms / 1000)
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}.${String(ms % 1000).padStart(3, '0')}`
}

export const price = (ticks: number): string => (ticks / 100).toFixed(2)

export interface LogRow { idx: number; time: string; kind: string; agent: string; side: string; price: string; size: string; note: string }
export function logRow(events: number[], i: number): LogRow {
  const o = i * COLS
  const kind = events[o + 1]!
  const side = events[o + 2]!
  const agent = AGENT_NAMES[events[o + 6]!] ?? ''
  let note = ''
  if (kind === KIND.trade) note = `${agent} ${side === 1 ? 'buys' : 'sells'} from ${AGENT_NAMES[events[o + 7]!]}`
  else if (kind === KIND.news) note = `jump ${(events[o + 7]! / 1000).toFixed(2)} in log-odds`
  else if (kind === KIND.resolve) note = events[o + 7] === 1 ? 'resolves YES: positions pay 1' : 'resolves NO: positions pay 0'
  else if (kind === KIND.reject) note = 'collateral check failed'
  else if (kind === KIND.halt) note = events[o + 7] === 1 ? 'kill switch: total loss' : 'kill switch: drawdown'
  else if (kind === KIND.stp) note = 'self-trade prevented'
  const isOrder = kind === KIND.place || kind === KIND.cancel || kind === KIND.trade || kind === KIND.reject || kind === KIND.stp
  return {
    idx: i, time: mmss(events[o]!), kind: KIND_NAMES[kind]!, agent: kind === KIND.trade ? AGENT_NAMES[events[o + 6]!]! : agent,
    side: isOrder ? (side === 1 ? 'bid' : 'ask') : '', price: isOrder ? price(events[o + 3]!) : '', size: isOrder ? String(events[o + 4]) : '', note,
  }
}
