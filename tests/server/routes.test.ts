import { readdirSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ACTIONS, KEY_ALLOWS, roleCan } from '@/lib/plans'
import type { Action } from '@/lib/plans'
import { mkKey, mkUser, sessionCookie } from './helpers'

const APP = join(process.cwd(), 'src', 'app')
const METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']

/** Routes that do not use route(): each says why it may be reached without a session or key. Anything not here must declare a permission. */
const OPEN: Record<string, string> = {
  'api/internal/housekeeping/route.ts:POST': 'own check: bearer INTERNAL_JOB_TOKEN compared in constant time, 404 while no token is configured',
}

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (name === 'route.ts') out.push(relative(APP, p).split(sep).join('/'))
  }
  return out
}

const files = walk(APP).sort()

function paramsFor(file: string): Record<string, string> {
  const o: Record<string, string> = {}
  for (const m of file.matchAll(/\[(\w+)\]/g)) o[m[1]!] = 'x'
  return o
}

type Mod = Record<string, ((req: Request, ctx: { params: Promise<unknown> }) => Promise<Response>) & { perm?: Action }>
const load = async (file: string): Promise<Mod> => (await import(/* @vite-ignore */ join(APP, file))) as Mod

const call = (h: Mod[string], file: string, method: string, headers: Record<string, string> = {}) =>
  h(new Request('http://localhost:3000/' + file.replace(/\/route\.ts$/, ''), { method, headers: { 'content-type': 'application/json', origin: 'http://localhost:3000', ...headers }, body: method === 'GET' || method === 'HEAD' ? undefined : '{}' }), { params: Promise.resolve(paramsFor(file)) })

async function wrapped() {
  const out: Array<{ file: string; method: string; perm: Action; h: Mod[string] }> = []
  for (const f of files) {
    const mod = await load(f)
    for (const m of Object.keys(mod).filter((k) => METHODS.includes(k))) if (mod[m]!.perm) out.push({ file: f, method: m, perm: mod[m]!.perm as Action, h: mod[m]! })
  }
  return out
}

const denied = (s: number) => s === 401 || s === 403

describe('every route has an explicit permission check', () => {
  it('finds the route files', () => {
    expect(files.length).toBeGreaterThanOrEqual(24)
  })

  it('wraps every handler with route({perm}) or lists it as open with a reason, and the open list has no stale entries', async () => {
    const seenOpen = new Set<string>()
    for (const f of files) {
      const mod = await load(f)
      const handlers = Object.keys(mod).filter((k) => METHODS.includes(k))
      expect(handlers.length, `${f} exports no HTTP handler`).toBeGreaterThan(0)
      for (const m of handlers) {
        const key = `${f}:${m}`
        if (key in OPEN) {
          seenOpen.add(key)
          expect(mod[m]!.perm, `${key} is listed open but is also wrapped`).toBeUndefined()
        } else {
          expect(ACTIONS, `${key} has no declared permission: wrap it in route(handler, { perm }) or list it in OPEN with a reason`).toContain(mod[m]!.perm)
        }
      }
    }
    expect([...seenOpen].sort()).toEqual(Object.keys(OPEN).sort())
  })

  it('answers 401 without credentials and with a bad key on every non-public route, and never 401/403 on a public one', async () => {
    for (const r of await wrapped()) {
      const anon = (await call(r.h, r.file, r.method)).status
      const bad = (await call(r.h, r.file, r.method, { authorization: 'Bearer spk_live_00000000_nope-nope-nope-nope-nope' })).status
      if (r.perm === 'public') {
        expect(denied(anon), `${r.file}:${r.method} anonymous`).toBe(false)
        expect(denied(bad), `${r.file}:${r.method} bad key on a public route`).toBe(false)
      } else {
        expect(anon, `${r.file}:${r.method} anonymous`).toBe(401)
        expect(bad, `${r.file}:${r.method} bad key`).toBe(401)
      }
    }
  })

  it('enforces the declared permission against real keys by scope', async () => {
    const u = await mkUser()
    const keys = { read: await mkKey(u, ['read']), run: await mkKey(u, ['run']), write: await mkKey(u, ['write']) }
    for (const r of await wrapped()) {
      for (const [scope, k] of Object.entries(keys)) {
        const allowed = (KEY_ALLOWS[r.perm] ?? []).includes(scope as 'read')
        const status = (await call(r.h, r.file, r.method, { authorization: `Bearer ${k.key}` })).status
        const label = `${r.file}:${r.method} (${r.perm}) with a ${scope} key`
        if (allowed) expect(denied(status), label).toBe(false)
        else expect(status, label).toBe(403)
      }
    }
  })

  it('enforces the declared permission against browser sessions by platform role', async () => {
    const member = await sessionCookie((await mkUser()).user.id)
    const operator = await sessionCookie((await mkUser({ role: 'operator' })).user.id)
    for (const r of await wrapped()) {
      for (const [role, cookie] of [['member', member], ['operator', operator]] as const) {
        const status = (await call(r.h, r.file, r.method, { cookie })).status
        const label = `${r.file}:${r.method} (${r.perm}) as ${role}`
        if (roleCan(role, r.perm)) expect(denied(status), label).toBe(false)
        else expect(status, label).toBe(403)
      }
    }
  })

  it('refuses a cross-site write made with a session cookie', async () => {
    const cookie = await sessionCookie((await mkUser()).user.id)
    const r = (await wrapped()).find((x) => x.file === 'api/v1/scenarios/route.ts' && x.method === 'POST')!
    expect((await call(r.h, r.file, r.method, { cookie, origin: 'https://evil.example' })).status).toBe(403)
    expect((await call(r.h, r.file, r.method, { cookie, origin: '' })).status).toBe(403)
  })

  it('keeps the internal housekeeping closed to anything but its token', async () => {
    const mod = await load('api/internal/housekeeping/route.ts')
    expect((await call(mod.POST!, 'api/internal/housekeeping/route.ts', 'POST')).status).toBe(401)
    expect((await call(mod.POST!, 'api/internal/housekeeping/route.ts', 'POST', { authorization: 'Bearer wrong-token-wrong-token-wrong-token-1' })).status).toBe(401)
  })
})

describe('workspace scoping on the API', () => {
  it('a key reaches only its own workspace and a session needs membership', async () => {
    const a = await mkUser()
    const b = await mkUser()
    const k = await mkKey(a, ['read', 'run', 'write'])
    const list = await load('api/v1/scenarios/route.ts')
    const get = (h: Record<string, string>, q = '') => list.GET!(new Request(`http://localhost:3000/api/v1/scenarios${q}`, { headers: h }), { params: Promise.resolve({}) })
    const own = await get({ authorization: `Bearer ${k.key}` })
    expect(own.status).toBe(200)
    expect(((await own.json()) as { data: unknown[] }).data.length).toBe(1)
    expect((await get({ authorization: `Bearer ${k.key}` }, `?workspace=${b.ws.slug}`)).status).toBe(404)
    const bc = await sessionCookie(b.user.id)
    expect((await get({ cookie: bc }, `?workspace=${a.ws.slug}`)).status).toBe(404)
    expect((await get({ cookie: bc })).status).toBe(400)
    expect((await get({ cookie: bc }, `?workspace=${b.ws.slug}`)).status).toBe(200)
  })
  it('runs through the API: 201 then 200 for the same inputs, 422 for bad parameters, the log matches the stored hash', async () => {
    const a = await mkUser()
    const k = await mkKey(a, ['read', 'run'])
    const runs = await load('api/v1/runs/route.ts')
    const post = (b: unknown) => runs.POST!(new Request('http://localhost:3000/api/v1/runs', { method: 'POST', headers: { authorization: `Bearer ${k.key}`, 'content-type': 'application/json' }, body: JSON.stringify(b) }), { params: Promise.resolve({}) })
    const body = { scenario: { horizonSec: 300 }, strategy: {}, seed: 5 }
    const r1 = await post(body)
    expect(r1.status).toBe(201)
    const run = (await r1.json()) as { id: string; hash: string }
    expect((await post(body)).status).toBe(200)
    expect((await post({ ...body, seed: -3 })).status).toBe(422)
    expect((await post({ ...body, strategy: { baseSpreadTicks: 99 } })).status).toBe(422)
    const log = await (await load('api/v1/runs/[id]/log/route.ts')).GET!(new Request('http://localhost:3000/x?limit=5', { headers: { authorization: `Bearer ${k.key}` } }), { params: Promise.resolve({ id: run.id }) })
    const lj = (await log.json()) as { hashMatches: boolean; rows: unknown[] }
    expect(lj.hashMatches).toBe(true)
    expect(lj.rows).toHaveLength(5)
  })
})
