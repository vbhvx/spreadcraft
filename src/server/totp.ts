/** RFC 6238 time-based one-time passwords, implemented here on node:crypto (HMAC-SHA1 per RFC 4226). No third-party library. */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

export function base32Encode(buf: Uint8Array): string {
  let bits = 0
  let value = 0
  let out = ''
  for (const b of buf) {
    value = (value << 8) | b
    bits += 8
    while (bits >= 5) { out += ALPHABET[(value >>> (bits - 5)) & 31]; bits -= 5 }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31]
  return out
}

export function base32Decode(s: string): Buffer {
  const clean = s.toUpperCase().replace(/=+$/, '').replace(/\s/g, '')
  let bits = 0
  let value = 0
  const out: number[] = []
  for (const ch of clean) {
    const i = ALPHABET.indexOf(ch)
    if (i < 0) throw new Error('invalid base32')
    value = (value << 5) | i
    bits += 5
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8 }
  }
  return Buffer.from(out)
}

export const newSecret = (bytes = 20): string => base32Encode(randomBytes(bytes))

/** HOTP (RFC 4226): HMAC-SHA1 over the 8-byte counter, dynamic truncation, `digits` decimal digits. */
export function hotp(secret: Buffer, counter: number, digits = 6): string {
  const msg = Buffer.alloc(8)
  msg.writeBigUInt64BE(BigInt(counter))
  const h = createHmac('sha1', secret).update(msg).digest()
  const o = h[h.length - 1]! & 15
  const bin = ((h[o]! & 0x7f) << 24) | (h[o + 1]! << 16) | (h[o + 2]! << 8) | h[o + 3]!
  return String(bin % 10 ** digits).padStart(digits, '0')
}

export const totp = (secretBase32: string, atMs = Date.now(), period = 30, digits = 6): string => hotp(base32Decode(secretBase32), Math.floor(atMs / 1000 / period), digits)

/** Accepts the current step and `window` steps either side, comparing in constant time. */
export function verifyTotp(secretBase32: string, code: string, atMs = Date.now(), window = 1, period = 30, digits = 6): boolean {
  const c = code.replace(/\s/g, '')
  if (!/^\d+$/.test(c) || c.length !== digits) return false
  const secret = base32Decode(secretBase32)
  const step = Math.floor(atMs / 1000 / period)
  let ok = false
  for (let d = -window; d <= window; d++) {
    const want = Buffer.from(hotp(secret, step + d, digits))
    if (timingSafeEqual(want, Buffer.from(c))) ok = true
  }
  return ok
}

export const otpauthUri = (secretBase32: string, email: string, issuer = 'Spreadcraft'): string =>
  `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(email)}?secret=${secretBase32}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`
