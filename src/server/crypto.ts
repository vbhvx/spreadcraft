import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'
import { env } from './env'

export const randomToken = (bytes = 32): string => randomBytes(bytes).toString('base64url')

/** SHA-256 over the secret plus a server pepper. Used for session, email, invite and API-key secrets (all high-entropy). */
export function hashSecret(secret: string): string {
  return createHmac('sha256', env().SECRET_KEY).update(secret).digest('hex')
}

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

export const sha256 = (s: string): string => createHash('sha256').update(s).digest('hex')

export function sixDigits(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0')
}

const key = () => createHash('sha256').update(`totp:${env().SECRET_KEY}`).digest()

/** AES-256-GCM for TOTP secrets at rest. */
export function encrypt(plain: string): string {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', key(), iv)
  const enc = Buffer.concat([c.update(plain, 'utf8'), c.final()])
  return [iv, c.getAuthTag(), enc].map((b) => b.toString('base64')).join('.')
}

export function decrypt(blob: string): string {
  const [iv, tag, enc] = blob.split('.').map((p) => Buffer.from(p, 'base64'))
  const d = createDecipheriv('aes-256-gcm', key(), iv!)
  d.setAuthTag(tag!)
  return Buffer.concat([d.update(enc!), d.final()]).toString('utf8')
}

const B32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
/** 26-character ULID-style id: 48-bit time then 80 random bits, Crockford base32. */
export function ulid(now = Date.now()): string {
  let t = ''
  let n = now
  for (let i = 0; i < 10; i++) {
    t = B32[n % 32] + t
    n = Math.floor(n / 32)
  }
  const r = randomBytes(10)
  let bits = ''
  for (const b of r) bits += b.toString(2).padStart(8, '0')
  let rand = ''
  for (let i = 0; i < 16; i++) rand += B32[parseInt(bits.slice(i * 5, i * 5 + 5), 2)]
  return t + rand
}
