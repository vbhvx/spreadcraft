import { describe, expect, it } from 'vitest'
import { base32Decode, base32Encode, hotp, newSecret, otpauthUri, totp, verifyTotp } from '@/server/totp'

const RFC_SECRET = Buffer.from('12345678901234567890')

describe('own TOTP (RFC 4226 and 6238 test vectors)', () => {
  it('HOTP matches the RFC 4226 appendix D values', () => {
    const want = ['755224', '287082', '359152', '969429', '338314', '254676', '287922', '162583', '399871', '520489']
    want.forEach((w, i) => expect(hotp(RFC_SECRET, i)).toBe(w))
  })
  it('TOTP matches the RFC 6238 SHA-1 vectors (8 digits)', () => {
    const s = base32Encode(RFC_SECRET)
    expect(totp(s, 59_000, 30, 8)).toBe('94287082')
    expect(totp(s, 1_111_111_109_000, 30, 8)).toBe('07081804')
    expect(totp(s, 2_000_000_000_000, 30, 8)).toBe('69279037')
  })
  it('base32 round-trips and verification honours the window and rejects junk', () => {
    const sec = newSecret()
    expect(base32Encode(base32Decode(sec))).toBe(sec)
    const now = 1_700_000_000_000
    expect(verifyTotp(sec, totp(sec, now), now)).toBe(true)
    expect(verifyTotp(sec, totp(sec, now - 30_000), now)).toBe(true)
    expect(verifyTotp(sec, totp(sec, now - 120_000), now)).toBe(false)
    expect(verifyTotp(sec, 'abcdef', now)).toBe(false)
    expect(verifyTotp(sec, '12345', now)).toBe(false)
    expect(otpauthUri(sec, 'a@b.test')).toContain(`secret=${sec}`)
  })
})
