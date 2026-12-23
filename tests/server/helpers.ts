import { randomUUID } from 'node:crypto'
import { one, query } from '@/server/db'
import { createApiKey, authenticateKey } from '@/server/apikeys'
import { signUp, verifyEmail, createSession } from '@/server/identity'
import type { UserRow } from '@/server/identity'
import { latestMail } from '@/server/mail'
import { keyPrincipal, userPrincipal } from '@/server/principal'
import { resetLimits } from '@/server/ratelimit'
import { homeWorkspace } from '@/server/workspaces'
import type { Actor } from '@/server/sims'

export const PASSWORD = 'correct horse battery staple 42'
export const ctx = { ip: '127.0.0.1', ua: 'vitest' }
let n = 0
const freshCtx = () => ({ ip: `10.${Math.floor(++n / 250) % 250}.${n % 250}.${Math.floor(Math.random() * 250)}`, ua: 'vitest' })

export async function mkUser(opts: { verified?: boolean; name?: string; plan?: string; role?: 'member' | 'operator'; onboarded?: boolean } = {}) {
  resetLimits()
  const tag = randomUUID().slice(0, 8)
  const email = `u-${tag}@example.test`
  const { userId, sessionToken } = await signUp({ name: opts.name ?? 'Test User', email, password: PASSWORD, plan: opts.plan }, freshCtx())
  if (opts.verified !== false) {
    const mail = await latestMail(email)
    await verifyEmail(new URL(mail!.link!).searchParams.get('token')!)
  }
  if (opts.role && opts.role !== 'member') await query('UPDATE users SET platform_role = $2 WHERE id = $1', [userId, opts.role])
  if (opts.onboarded !== false) await query('UPDATE users SET onboarding_done = true, onboarding_step = 4 WHERE id = $1', [userId])
  const user = (await one<UserRow>('SELECT * FROM users WHERE id = $1', [userId]))!
  const ws = (await homeWorkspace(userId))!
  const actor: Actor = { user, ip: '127.0.0.1', via: 'session' }
  return { user, email, handle: user.handle, sessionToken, ws, actor, principal: userPrincipal(user, 'test-session') }
}

export async function mkKey(u: { user: UserRow; ws: { id: string } }, scopes: string[] = ['read']) {
  const k = await createApiKey(u.user, u.ws.id, 'k-' + randomUUID().slice(0, 4), scopes, PASSWORD)
  const a = (await authenticateKey(`Bearer ${k.key}`))!
  return { ...k, principal: keyPrincipal(a.user, a.keyId, a.name, a.scopes, a.workspaceId) }
}

export async function sessionCookie(userId: string): Promise<string> {
  const s = await createSession(userId, ctx)
  return `spreadcraft_session=${s.token}`
}

export const DAY = 86_400_000
