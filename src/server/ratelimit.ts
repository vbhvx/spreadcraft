/** In-process token bucket. One process owns it; a shared store (Redis) would replace it in a multi-node deployment. */
interface Bucket { tokens: number; at: number }
type G = typeof globalThis & { __scBuckets?: Map<string, Bucket> }
const buckets = ((globalThis as G).__scBuckets ??= new Map<string, Bucket>())

export interface LimitResult { ok: boolean; retryAfterSec: number; remaining: number; limit: number }

export function take(key: string, ratePerSec: number, burst: number, now = Date.now()): LimitResult {
  let b = buckets.get(key)
  if (!b) {
    b = { tokens: burst, at: now }
    buckets.set(key, b)
  }
  b.tokens = Math.min(burst, b.tokens + ((now - b.at) / 1000) * ratePerSec)
  b.at = now
  if (buckets.size > 20_000) for (const [k, v] of buckets) if (now - v.at > 120_000) buckets.delete(k)
  if (b.tokens >= 1) {
    b.tokens -= 1
    return { ok: true, retryAfterSec: 0, remaining: Math.floor(b.tokens), limit: burst }
  }
  return { ok: false, retryAfterSec: Math.max(1, Math.ceil((1 - b.tokens) / ratePerSec)), remaining: 0, limit: burst }
}

export function resetLimits(): void {
  buckets.clear()
}
