/**
 * The client address for audit rows and session lists. X-Forwarded-For is client-controlled unless a proxy you run appends to it, so it
 * is read only when TRUSTED_PROXY_HOPS says how many such proxies there are: the address is then the entry that many places from the
 * right (the one your outermost trusted proxy saw), never the leftmost entry, which a caller can forge.
 */
export function clientIp(xff: string | null | undefined, hops: number): string {
  if (!hops || !xff) return 'unknown'
  const parts = xff.split(',').map((s) => s.trim()).filter(Boolean)
  if (parts.length < hops) return 'unknown'
  const ip = parts[parts.length - hops]!
  return /^[0-9a-fA-F:.]{2,45}$/.test(ip) ? ip : 'unknown'
}
