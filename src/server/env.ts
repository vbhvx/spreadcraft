import { z } from 'zod'

/** Used only outside production, so a fresh checkout runs without setup. Production refuses to start without a real value. */
export const DEV_SECRET_KEY = 'spreadcraft-dev-secret-key-not-for-production-0123456789'

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  APP_URL: z.string().default('http://localhost:3000'),
  /** Pepper for token and API-key hashes, and the key for TOTP encryption. */
  SECRET_KEY: z.string().optional(),
  /** Show the simulated mail outbox at /dev/mail and the simulated OAuth screens. Defaults on outside production and off in production. */
  DEV_MAILBOX: z.string().optional(),
  /** Bearer token for POST /api/internal/sweep. Required in production (32+ characters); without it the endpoint is closed. */
  INTERNAL_JOB_TOKEN: z.string().optional(),
  /** How many reverse proxies you control sit in front of this app. 0 (default): X-Forwarded-For is ignored and client IPs are recorded as "unknown". */
  TRUSTED_PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(0),
  NODE_ENV: z.string().default('development'),
})

export type Env = Omit<z.infer<typeof schema>, 'SECRET_KEY' | 'INTERNAL_JOB_TOKEN' | 'DEV_MAILBOX'> & { SECRET_KEY: string; INTERNAL_JOB_TOKEN?: string; DEV_MAILBOX: string }
let cached: Env | undefined

/** Secrets must be 32+ characters. In production a missing or short value throws; elsewhere the dev default fills in only when unset. */
export function resolveSecret(name: string, value: string | undefined, production: boolean, devDefault?: string): string | undefined {
  if (production) {
    if (!value || value.length < 32) throw new Error(`${name} must be set to at least 32 characters in production`)
    return value
  }
  if (value === undefined || value === '') return devDefault
  if (value.length < 32) throw new Error(`${name} must be at least 32 characters`)
  return value
}

export function parseEnv(source: NodeJS.ProcessEnv): Env {
  const r = schema.safeParse(source)
  if (!r.success) throw new Error(`Invalid environment: ${r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`)
  const production = r.data.NODE_ENV === 'production'
  const SECRET_KEY = resolveSecret('SECRET_KEY', r.data.SECRET_KEY, production, DEV_SECRET_KEY)!
  const INTERNAL_JOB_TOKEN = resolveSecret('INTERNAL_JOB_TOKEN', r.data.INTERNAL_JOB_TOKEN, production)
  return { ...r.data, SECRET_KEY, INTERNAL_JOB_TOKEN, DEV_MAILBOX: r.data.DEV_MAILBOX ?? (production ? '0' : '1') }
}

export function env(): Env {
  return (cached ??= parseEnv(process.env))
}
