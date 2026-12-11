import { randomUUID } from 'node:crypto'
import { authenticateKey } from './apikeys'
import { clientIp } from './clientip'
import { one, query } from './db'
import { env } from './env'
import { AppError, problem } from './errors'
import { resolveSession } from './identity'
import { assertCan, keyPrincipal, userPrincipal } from './principal'
import type { Principal } from './principal'
import { take } from './ratelimit'
import { SESSION_COOKIE } from './session-names'
import { PLANS } from '@/lib/plans'
import type { Action } from '@/lib/plans'

export interface ApiCtx<P = Record<string, string>> {
  req: Request
  /** Null only on routes declared `public`. Every other route has a principal by the time the handler runs. */
  p: Principal
  params: P
  requestId: string
  url: URL
  ip: string
}

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }

export function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...JSON_HEADERS, ...extra } })
}

function sameOrigin(req: Request): boolean {
  const origin = req.headers.get('origin')
  if (!origin) return false
  const host = req.headers.get('host')
  try {
    const o = new URL(origin)
    return o.host === host || o.host === new URL(env().APP_URL).host
  } catch {
    return false
  }
}

function cookieValue(req: Request, name: string): string | undefined {
  const raw = req.headers.get('cookie')
  if (!raw) return undefined
  for (const part of raw.split(';')) {
    const i = part.indexOf('=')
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim())
  }
  return undefined
}

/** Client address: X-Forwarded-For is honoured only up to TRUSTED_PROXY_HOPS (see clientip.ts). */
export const requestIp = (req: Request): string => clientIp(req.headers.get('x-forwarded-for'), env().TRUSTED_PROXY_HOPS)

/** Bearer API key first; otherwise the browser session (same-origin only for anything that changes state). Null when nothing valid was sent. */
export async function authenticate(req: Request): Promise<Principal | null> {
  const auth = req.headers.get('authorization')
  if (auth) {
    const k = await authenticateKey(auth)
    return k ? keyPrincipal(k.user, k.keyId, k.name, k.scopes, k.workspaceId) : null
  }
  const s = await resolveSession(cookieValue(req, SESSION_COOKIE))
  if (!s || s.mfaPending) return null
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !sameOrigin(req)) throw new AppError('FORBIDDEN', 'Cross-site request refused.')
  return userPrincipal(s.user, s.id)
}

type Handler<P> = (c: ApiCtx<P>) => Promise<Response | { status?: number; body: unknown } | unknown>
export type LimitClass = 'read' | 'write' | 'run'
/** Token buckets per caller: members 300 reads a minute, run creation 30 a minute (SYSTEM_ARCH 7.4), anonymous 60 reads a minute. */
const LIMITS: Record<LimitClass, { perSec: number; burst: number }> = {
  read: { perSec: 5, burst: 300 }, write: { perSec: 1, burst: 60 }, run: { perSec: 0.5, burst: 30 },
}
const ANON: Record<LimitClass, { perSec: number; burst: number }> = {
  read: { perSec: 1, burst: 60 }, write: { perSec: 0.2, burst: 12 }, run: { perSec: 0.2, burst: 12 },
}
/** When the client address is unknown (no trusted proxy configured) every anonymous caller shares one bucket, so it gets a larger allowance. */
const SHARED_ANON_FACTOR = 20

/** Every wrapped route names the permission it needs. The route-walk test fails on a handler without one. */
export type RouteHandler = ((req: Request, ctx: { params: Promise<any> }) => Promise<Response>) & { perm: Action }

/** Wrap a route handler: request id, authentication, the declared permission, a rate limit, the plan's daily quota for keys, a request log and problem+json errors. */
export function route<P = Record<string, string>>(handler: Handler<P>, opts: { perm: Action; limit?: LimitClass; name?: string }): RouteHandler {
  const fn = async (req: Request, ctx: { params: Promise<P> }): Promise<Response> => {
    const requestId = req.headers.get('x-request-id') ?? `req_${randomUUID().slice(0, 12)}`
    const started = Date.now()
    const ip = requestIp(req)
    let p: Principal | null = null
    let res: Response
    try {
      const params = await ctx.params
      const cls = opts.limit ?? (req.method === 'GET' || req.method === 'HEAD' ? 'read' : 'write')
      let limitHeaders: Record<string, string> = {}
      if (opts.perm !== 'public') {
        p = await authenticate(req)
        assertCan(p, opts.perm)
      }
      const L = p ? LIMITS[cls] : ANON[cls]
      const f = !p && ip === 'unknown' ? SHARED_ANON_FACTOR : 1
      const lim = take(p ? `api:${cls}:${p.type}:${p.credentialId}` : `anon:${cls}:${ip}`, L.perSec * f, L.burst * f)
      limitHeaders = { 'ratelimit-limit': String(lim.limit), 'ratelimit-remaining': String(lim.remaining), 'ratelimit-reset': String(lim.ok ? 0 : lim.retryAfterSec) }
      if (!lim.ok) throw new AppError('RATE_LIMITED', 'Too many requests.', { retry_after: lim.retryAfterSec })
      if (p?.type === 'api_key') await assertDailyQuota(p.userId)
      const out = await handler({ req, p: p as Principal, params, requestId, url: new URL(req.url), ip })
      if (out instanceof Response) {
        out.headers.set('x-request-id', requestId)
        for (const [k, v] of Object.entries(limitHeaders)) out.headers.set(k, v)
        res = out
      } else {
        const o = out as { status?: number; body?: unknown } | undefined
        const isEnvelope = o && typeof o === 'object' && 'body' in o && Object.keys(o).every((k) => k === 'status' || k === 'body')
        res = json(isEnvelope ? o.body : out, isEnvelope ? (o.status ?? 200) : 200, { 'x-request-id': requestId, ...limitHeaders })
      }
    } catch (e) {
      const { status, body } = problem(e, requestId)
      if (status === 500) console.error(JSON.stringify({ level: 'error', request_id: requestId, msg: (e as Error).message }))
      const retry: Record<string, string> = e instanceof AppError && typeof e.extra.retry_after === 'number' ? { 'retry-after': String(e.extra.retry_after) } : {}
      res = new Response(JSON.stringify(body), { status, headers: { ...JSON_HEADERS, 'content-type': 'application/problem+json; charset=utf-8', 'x-request-id': requestId, ...retry } })
    }
    if (p?.type === 'api_key') {
      void query('INSERT INTO api_requests(user_id, api_key_id, method, route, status, latency_ms) VALUES ($1,$2,$3,$4,$5,$6)', [p.userId, p.credentialId, req.method, opts.name ?? new URL(req.url).pathname.replace(/[0-9a-f-]{36}/g, ':id'), res.status, Date.now() - started]).catch(() => {})
    }
    return res
  }
  return Object.assign(fn, { perm: opts.perm })
}

async function assertDailyQuota(userId: string): Promise<void> {
  const w = await one<{ plan: keyof typeof PLANS; n: number }>(
    `SELECT s.plan, (SELECT count(*)::int FROM api_requests r WHERE r.user_id = s.user_id AND r.created_at >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC') AS n FROM subscriptions s WHERE s.user_id = $1`,
    [userId],
  )
  if (w && w.n >= PLANS[w.plan].dailyRequests) throw new AppError('QUOTA_EXCEEDED', `The ${PLANS[w.plan].name} plan allows ${PLANS[w.plan].dailyRequests.toLocaleString('en-US')} API requests a day. The count resets at 00:00 UTC.`)
}

export async function readJson(req: Request, maxBytes = 256 * 1024): Promise<unknown> {
  const len = Number(req.headers.get('content-length') ?? 0)
  if (len > maxBytes) throw new AppError('BAD_REQUEST', 'Request body is larger than 256 KB.')
  const text = await req.text()
  if (text.length > maxBytes) throw new AppError('BAD_REQUEST', 'Request body is larger than 256 KB.')
  if (!text.trim()) return {}
  try {
    return JSON.parse(text)
  } catch {
    throw new AppError('BAD_REQUEST', 'Body must be valid JSON.')
  }
}
