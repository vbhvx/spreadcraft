/** Number, probability and duration formatting shared by pages and components. Pure, so it runs on server and client. */
export const money = (n: number | string, dp = 2): string => Number(n).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp })
export const signed = (n: number, dp = 2): string => `${n > 0 ? '+' : n < 0 ? '-' : ''}${money(Math.abs(n), dp)}`
export const pct = (p: number, dp = 0): string => `${(p * 100).toFixed(dp)}%`
export const cents = (p: number): string => (p).toFixed(2)

const UNITS: Array<[string, number]> = [['day', 86_400_000], ['hour', 3_600_000], ['minute', 60_000]]

/** "3 days 4 hours": a spoken-friendly duration, at most two units. `ms` may be negative (then it reads "ago"). */
export function duration(ms: number): string {
  const abs = Math.abs(ms)
  if (abs < 60_000) return ms >= 0 ? 'less than a minute' : 'under a minute ago'
  const parts: string[] = []
  let rest = abs
  for (const [name, size] of UNITS) {
    const n = Math.floor(rest / size)
    if (n > 0 && parts.length < 2) parts.push(`${n} ${name}${n === 1 ? '' : 's'}`)
    rest -= n * size
  }
  return ms >= 0 ? parts.join(' ') : `${parts.join(' ')} ago`
}

/** Cents as dollars. `signed` adds + or -. Simulated money only. */
export const usd = (cents: number, signed = false): string => {
  const abs = Math.abs(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return `${signed ? (cents > 0.5 ? '+' : cents < -0.5 ? '-' : '') : cents < 0 ? '-' : ''}$${abs}`
}
export const plusMinusTone = (cents: number): string => (cents > 0.5 ? 'text-ok' : cents < -0.5 ? 'text-err' : 'text-ink-2')
