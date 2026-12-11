import { AGENT_NAMES, COLS, KIND_NAMES } from './sim'

/** The event log as CSV: simulated time in milliseconds, never wall-clock. */
export function eventsCsv(events: number[]): string {
  const lines = ['t_ms,kind,side,price_ticks,size,order_id,agent,aux']
  for (let i = 0; i < events.length; i += COLS) {
    lines.push([events[i], KIND_NAMES[events[i + 1]!], events[i + 2], events[i + 3], events[i + 4], events[i + 5], AGENT_NAMES[events[i + 6]!], events[i + 7]].join(','))
  }
  return lines.join('\n') + '\n'
}
