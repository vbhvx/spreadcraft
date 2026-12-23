import { describe, expect, it } from 'vitest'
import { DEV_SECRET_KEY, parseEnv, resolveSecret } from '@/server/env'
import { clientIp } from '@/server/clientip'

const base = { DATABASE_URL: 'postgresql://x@localhost/x' }
const GOOD = 'a'.repeat(32)

describe('environment secrets', () => {
  it('in production throws when a secret is unset, empty or shorter than 32 characters', () => {
    expect(() => parseEnv({ ...base, NODE_ENV: 'production', INTERNAL_JOB_TOKEN: GOOD })).toThrow(/SECRET_KEY/)
    expect(() => parseEnv({ ...base, NODE_ENV: 'production', SECRET_KEY: '', INTERNAL_JOB_TOKEN: GOOD })).toThrow(/SECRET_KEY/)
    expect(() => parseEnv({ ...base, NODE_ENV: 'production', SECRET_KEY: 'short', INTERNAL_JOB_TOKEN: GOOD })).toThrow(/SECRET_KEY/)
    expect(() => parseEnv({ ...base, NODE_ENV: 'production', SECRET_KEY: GOOD })).toThrow(/INTERNAL_JOB_TOKEN/)
    expect(() => parseEnv({ ...base, NODE_ENV: 'production', SECRET_KEY: GOOD, INTERNAL_JOB_TOKEN: 'x'.repeat(31) })).toThrow(/INTERNAL_JOB_TOKEN/)
    const ok = parseEnv({ ...base, NODE_ENV: 'production', SECRET_KEY: GOOD, INTERNAL_JOB_TOKEN: GOOD })
    expect(ok.SECRET_KEY).toBe(GOOD)
  })

  it('outside production falls back to the dev key only when unset, and still rejects a short value', () => {
    expect(parseEnv({ ...base, NODE_ENV: 'development' }).SECRET_KEY).toBe(DEV_SECRET_KEY)
    expect(parseEnv({ ...base, NODE_ENV: 'test', SECRET_KEY: '' }).SECRET_KEY).toBe(DEV_SECRET_KEY)
    expect(() => parseEnv({ ...base, NODE_ENV: 'development', SECRET_KEY: 'short' })).toThrow(/at least 32/)
    expect(parseEnv({ ...base, NODE_ENV: 'development', INTERNAL_JOB_TOKEN: undefined }).INTERNAL_JOB_TOKEN).toBeUndefined()
  })

  it('the dev mailbox is on outside production and off in production unless set', () => {
    expect(parseEnv({ ...base, NODE_ENV: 'development' }).DEV_MAILBOX).toBe('1')
    expect(parseEnv({ ...base, NODE_ENV: 'production', SECRET_KEY: GOOD, INTERNAL_JOB_TOKEN: GOOD }).DEV_MAILBOX).toBe('0')
  })

  it('resolveSecret has no dev default unless one is given', () => {
    expect(resolveSecret('X', undefined, false)).toBeUndefined()
    expect(resolveSecret('X', undefined, false, 'dev')).toBe('dev')
    expect(() => resolveSecret('X', undefined, true, 'dev')).toThrow()
  })
})

describe('client address from X-Forwarded-For', () => {
  it('ignores the header unless a trusted proxy count is configured', () => {
    expect(clientIp('1.2.3.4', 0)).toBe('unknown')
    expect(clientIp(null, 1)).toBe('unknown')
  })
  it('reads the entry the outermost trusted proxy appended, never the leftmost one a caller can forge', () => {
    expect(clientIp('6.6.6.6, 9.9.9.9', 1)).toBe('9.9.9.9')
    expect(clientIp('6.6.6.6, 9.9.9.9, 10.0.0.1', 2)).toBe('9.9.9.9')
    expect(clientIp('9.9.9.9', 2)).toBe('unknown')
    expect(clientIp('not-an-ip!', 1)).toBe('unknown')
  })
})
