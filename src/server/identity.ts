import { newSecret, otpauthUri, verifyTotp } from './totp'
import { randomBytes } from 'node:crypto'
import { z } from 'zod'
import { audit } from './audit'
import { decrypt, encrypt, hashSecret, randomToken, safeEqual, sixDigits } from './crypto'
import { one, query, tx } from './db'
import type { Tx } from './db'
import { AppError } from './errors'
import { absUrl, sendMail } from './mail'
import { checkPassword, hashPassword, passwordProblem } from './passwords'
import { take } from './ratelimit'
import { isPlanId } from '@/lib/plans'
import { createPersonalWorkspaceTx } from './workspaces'
import { userScope } from './audit'
import type { PlatformRole } from '@/lib/plans'

export interface ReqCtx { ip: string; ua: string }
export const NO_CTX: ReqCtx = { ip: '', ua: '' }

export interface UserRow {
  id: string
  email: string
  name: string
  password_hash: string
  handle: string
  email_verified_at: Date | null
  status: 'active' | 'deactivated'
  deactivated_at: Date | null
  platform_role: PlatformRole
  totp_secret_enc: string | null
  totp_enabled: boolean
  email_otp_enabled: boolean
  org_name: string
  role_title: '' | 'student' | 'educator' | 'developer' | 'researcher'
  default_risk: 'cautious' | 'balanced' | 'aggressive'
  is_system: boolean
  theme: 'system' | 'light' | 'dark'
  locale: string
  timezone: string
  notif_prefs: Record<string, boolean>
  onboarding_step: number
  onboarding_done: boolean
  signup_plan: string | null
  failed_logins: number
  locked_until: Date | null
  last_auth_at: Date
  created_at: Date
}

const DAY = 86_400_000
export const SESSION_IDLE_MS = 30 * DAY
export const SESSION_ABSOLUTE_MS = 90 * DAY

const emailSchema = z.string().trim().toLowerCase().email().max(254)

const RESERVED = new Set(['admin', 'spreadcraft', 'support', 'operator', 'system', 'root', 'api', 'null', 'undefined', 'help', 'staff'])

// ------------------------------------------------------------------------------------------------ tokens

async function issueToken(userId: string, purpose: 'verify' | 'reset', ttlMs: number, t?: Tx): Promise<string> {
  const raw = randomToken(32)
  const sql = `INSERT INTO email_tokens(user_id, purpose, token_hash, expires_at) VALUES ($1,$2,$3, now() + ($4 || ' milliseconds')::interval)`
  const args = [userId, purpose, hashSecret(raw), String(ttlMs)]
  if (t) await t.rows(sql, args)
  else await query(sql, args)
  return raw
}

async function consumeToken(raw: string, purpose: 'verify' | 'reset'): Promise<string | null> {
  const row = await one<{ id: string; user_id: string }>(
    `UPDATE email_tokens SET consumed_at = now()
      WHERE id = (SELECT id FROM email_tokens WHERE token_hash = $1 AND purpose = $2 AND consumed_at IS NULL AND expires_at > now() LIMIT 1)
      RETURNING id, user_id`,
    [hashSecret(raw), purpose],
  )
  return row?.user_id ?? null
}

export async function sendVerification(user: Pick<UserRow, 'id' | 'email' | 'name'>): Promise<void> {
  await query(`UPDATE email_tokens SET consumed_at = now() WHERE user_id = $1 AND purpose = 'verify' AND consumed_at IS NULL`, [user.id])
  const raw = await issueToken(user.id, 'verify', DAY)
  const link = absUrl(`/verify-email?token=${raw}`)
  await sendMail(user.email, 'Verify your email for Spreadcraft', `Hi ${user.name || 'there'},\n\nConfirm your email address to create API keys and share scenarios publicly:\n${link}\n\nThe link works once and expires in 24 hours.`, link)
}

export async function verifyEmail(raw: string): Promise<boolean> {
  const uid = await consumeToken(raw, 'verify')
  if (!uid) return false
  await query('UPDATE users SET email_verified_at = COALESCE(email_verified_at, now()) WHERE id = $1', [uid])
  return true
}

// ----------------------------------------------------------------------------------------------- sign up

export interface SignUpInput { name?: string; email: string; password: string; plan?: string | null }

const optName = z.string().trim().max(100)

export async function signUp(input: SignUpInput, ctx: ReqCtx = NO_CTX): Promise<{ userId: string; sessionToken: string }> {
  const rl = take(`signup:${ctx.ip}`, 0.2, 10)
  if (!rl.ok) throw new AppError('RATE_LIMITED', 'Too many sign-ups from this address. Try again later.', { retry_after: rl.retryAfterSec })
  const name = optName.safeParse(input.name ?? '')
  if (!name.success) throw new AppError('BAD_REQUEST', 'Names are at most 100 characters.')
  const email = emailSchema.safeParse(input.email)
  if (!email.success) throw new AppError('BAD_REQUEST', 'Enter a valid email address.')
  const prob = passwordProblem(input.password)
  if (prob) throw new AppError('BAD_REQUEST', prob)
  const pw = await hashPassword(input.password)
  const plan = isPlanId(input.plan) ? input.plan : null
  const u = await tx(async (t) => createUserTx(t, { email: email.data, handle: await freeHandle(t, email.data.split('@')[0]!), name: name.data, passwordHash: pw, plan, verified: false }))
  await sendVerification(u)
  const s = await createSession(u.id, ctx)
  await audit({ scope: userScope(u.id), actorType: 'user', actorId: u.id, actorLabel: u.handle, action: 'account.signup', ip: ctx.ip, metadata: { plan } })
  return { userId: u.id, sessionToken: s.token }
}

/** The one place accounts are born: user row, a Free subscription, and a personal workspace seeded with a sample scenario and strategy. */
export async function createUserTx(t: Tx, p: { email: string; handle: string; name: string; passwordHash: string; plan: string | null; verified: boolean }): Promise<UserRow> {
  if (await t.one('SELECT 1 AS x FROM users WHERE email = $1', [p.email])) throw new AppError('CONFLICT', 'An account with this email already exists. Log in instead.')
  if (await t.one('SELECT 1 AS x FROM users WHERE handle = $1', [p.handle])) throw new AppError('CONFLICT', 'That handle is taken. Choose another.')
  const u = (await t.one<UserRow>(
    `INSERT INTO users(email, handle, name, password_hash, signup_plan, email_verified_at) VALUES ($1,$2,$3,$4,$5, CASE WHEN $6::boolean THEN now() END) RETURNING *`,
    [p.email, p.handle, p.name, p.passwordHash, p.plan, p.verified],
  ))!
  await t.rows(`INSERT INTO subscriptions(user_id, plan) VALUES ($1,'free')`, [u.id])
  await createPersonalWorkspaceTx(t, u)
  return u
}

// ------------------------------------------------------------------------------------------------ sessions

export async function createSession(userId: string, ctx: ReqCtx, opts: { mfaPending?: boolean } = {}): Promise<{ token: string; expiresAt: Date }> {
  const token = randomToken(32)
  const now = Date.now()
  const expiresAt = new Date(now + (opts.mfaPending ? 15 * 60_000 : SESSION_IDLE_MS))
  await query(
    `INSERT INTO sessions(user_id, token_hash, mfa_pending, ip, user_agent, expires_at, absolute_expires_at) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [userId, hashSecret(token), !!opts.mfaPending, ctx.ip, ctx.ua.slice(0, 300), expiresAt, new Date(now + SESSION_ABSOLUTE_MS)],
  )
  if (!opts.mfaPending) await query('UPDATE users SET last_auth_at = now() WHERE id = $1', [userId])
  return { token, expiresAt }
}

export interface SessionInfo { id: string; mfaPending: boolean; user: UserRow }

export async function resolveSession(token: string | undefined): Promise<SessionInfo | null> {
  if (!token) return null
  const row = await one<{ sid: string; mfa_pending: boolean; last_seen_at: Date; absolute_expires_at: Date } & UserRow>(
    `SELECT s.id AS sid, s.mfa_pending, s.last_seen_at, s.absolute_expires_at, u.*
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now() AND s.absolute_expires_at > now()`,
    [hashSecret(token)],
  )
  if (!row) return null
  if (row.status !== 'active') return null
  if (!row.mfa_pending && Date.now() - row.last_seen_at.getTime() > 5 * 60_000) {
    await query(
      `UPDATE sessions SET last_seen_at = now(), expires_at = LEAST(now() + interval '30 days', absolute_expires_at) WHERE id = $1`,
      [row.sid],
    )
  }
  const { sid, mfa_pending, last_seen_at: _l, absolute_expires_at: _a, ...user } = row
  return { id: sid, mfaPending: mfa_pending, user: user as UserRow }
}

export async function revokeSession(sessionId: string, userId: string): Promise<void> {
  await query('UPDATE sessions SET revoked_at = now() WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL', [sessionId, userId])
}
export async function revokeOtherSessions(userId: string, keepId: string): Promise<number> {
  return (await query('UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND id <> $2 AND revoked_at IS NULL RETURNING id', [userId, keepId])).length
}
export async function revokeAllSessions(userId: string): Promise<void> {
  await query('UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [userId])
}
export async function listSessions(userId: string) {
  return query<{ id: string; ip: string; user_agent: string; created_at: Date; last_seen_at: Date }>(
    `SELECT id, ip, user_agent, created_at, last_seen_at FROM sessions
      WHERE user_id = $1 AND revoked_at IS NULL AND mfa_pending = false AND expires_at > now() ORDER BY last_seen_at DESC`,
    [userId],
  )
}
export async function revokeByToken(token: string): Promise<void> {
  await query('UPDATE sessions SET revoked_at = now() WHERE token_hash = $1', [hashSecret(token)])
}

// -------------------------------------------------------------------------------------------------- log in

export type LoginResult =
  | { kind: 'ok'; token: string; user: UserRow }
  | { kind: 'mfa'; token: string; user: UserRow }
  | { kind: 'reactivate'; user: UserRow }

const BAD_LOGIN = 'Email or password is incorrect.'
const DUMMY_HASH = '$argon2id$v=19$m=4096,t=1,p=1$c29tZXNhbHRzb21lc2FsdA$6W0z8mYQ0tTqf9mH3o0mJ5k1Jt0xvY5sVgZ3Tn2m0c4'

export async function logIn(emailIn: string, password: string, ctx: ReqCtx = NO_CTX, opts: { reactivate?: boolean } = {}): Promise<LoginResult> {
  const email = emailSchema.safeParse(emailIn)
  if (!email.success) throw new AppError('UNAUTHENTICATED', BAD_LOGIN)
  const rl = take(`login:${ctx.ip}`, 1, 20)
  if (!rl.ok) throw new AppError('RATE_LIMITED', 'Too many attempts. Wait a moment and try again.', { retry_after: rl.retryAfterSec })
  const user = await one<UserRow>('SELECT * FROM users WHERE email = $1', [email.data])
  if (!user) {
    await checkPassword(DUMMY_HASH, password) // keep timing similar
    throw new AppError('UNAUTHENTICATED', BAD_LOGIN)
  }
  if (user.locked_until && user.locked_until.getTime() > Date.now()) {
    throw new AppError('RATE_LIMITED', 'Too many failed attempts. Try again in a few minutes, or reset your password.', {
      retry_after: Math.ceil((user.locked_until.getTime() - Date.now()) / 1000),
    })
  }
  if (!(await checkPassword(user.password_hash, password))) {
    const fails = user.failed_logins + 1
    const lock = fails >= 5 ? new Date(Date.now() + Math.min(15, 2 ** (fails - 5)) * 60_000) : null
    await query('UPDATE users SET failed_logins = $2, locked_until = $3 WHERE id = $1', [user.id, fails, lock])
    throw new AppError('UNAUTHENTICATED', BAD_LOGIN)
  }
  await query('UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = $1', [user.id])
  if (user.status !== 'active') {
    if (!opts.reactivate) return { kind: 'reactivate', user }
    await query(`UPDATE users SET status = 'active', deactivated_at = NULL WHERE id = $1`, [user.id])
    user.status = 'active'
    await audit({ scope: userScope(user.id), actorType: 'user', actorId: user.id, actorLabel: user.handle, action: 'account.reactivate', ip: ctx.ip })
  }
  if (user.totp_enabled || user.email_otp_enabled) {
    const s = await createSession(user.id, ctx, { mfaPending: true })
    return { kind: 'mfa', token: s.token, user }
  }
  const s = await createSession(user.id, ctx)
  return { kind: 'ok', token: s.token, user }
}

// ------------------------------------------------------------------------------------------ password reset

export async function requestPasswordReset(emailIn: string, ctx: ReqCtx = NO_CTX): Promise<void> {
  const email = emailSchema.safeParse(emailIn)
  const rl = take(`reset:${ctx.ip}`, 0.1, 5)
  if (!rl.ok || !email.success) return // identical response either way
  const user = await one<UserRow>(`SELECT * FROM users WHERE email = $1 AND status = 'active'`, [email.data])
  if (!user) return
  const raw = await issueToken(user.id, 'reset', 30 * 60_000)
  const link = absUrl(`/reset-password?token=${raw}`)
  await sendMail(user.email, 'Reset your Spreadcraft password', `Use this link to choose a new password:\n${link}\n\nIt works once and expires in 30 minutes. If you did not ask for it, ignore this message.`, link)
}

export async function resetPassword(raw: string, newPassword: string, ctx: ReqCtx = NO_CTX): Promise<void> {
  const prob = passwordProblem(newPassword)
  if (prob) throw new AppError('BAD_REQUEST', prob)
  const open = await one<{ user_id: string }>(
    `SELECT user_id FROM email_tokens WHERE token_hash = $1 AND purpose = 'reset' AND consumed_at IS NULL AND expires_at > now()`,
    [hashSecret(raw)],
  )
  if (!open) throw new AppError('BAD_REQUEST', 'This reset link is invalid or has expired. Ask for a new one.')
  const uid = await consumeToken(raw, 'reset')
  if (!uid) throw new AppError('BAD_REQUEST', 'This reset link is invalid or has expired. Ask for a new one.')
  await query('UPDATE users SET password_hash = $2, failed_logins = 0, locked_until = NULL, last_auth_at = now() WHERE id = $1', [uid, await hashPassword(newPassword)])
  await revokeAllSessions(uid)
  const u = (await one<UserRow>('SELECT * FROM users WHERE id = $1', [uid]))!
  await sendMail(u.email, 'Your Spreadcraft password was changed', 'Your password was just reset and every session was signed out. If this was not you, reset it again and contact support.')
  await audit({ scope: userScope(uid), actorType: 'user', actorId: uid, actorLabel: u.handle, action: 'account.password_reset', ip: ctx.ip })
}

export async function changePassword(user: UserRow, current: string, next: string, keepSessionId: string): Promise<void> {
  if (!(await checkPassword(user.password_hash, current))) throw new AppError('UNAUTHENTICATED', 'Current password is incorrect.')
  const prob = passwordProblem(next)
  if (prob) throw new AppError('BAD_REQUEST', prob)
  await query('UPDATE users SET password_hash = $2 WHERE id = $1', [user.id, await hashPassword(next)])
  await revokeOtherSessions(user.id, keepSessionId)
  await audit({ scope: userScope(user.id), actorType: 'user', actorId: user.id, actorLabel: user.handle, action: 'account.password_change' })
}

export async function confirmPassword(user: UserRow, password: string): Promise<void> {
  if (!password || !(await checkPassword(user.password_hash, password))) throw new AppError('UNAUTHENTICATED', 'Password is incorrect.')
}

// ------------------------------------------------------------------------------------------------- two-factor

export function totpValid(secretBase32: string, _email: string, code: string): boolean {
  return verifyTotp(secretBase32, code)
}

export async function beginTotpSetup(user: UserRow): Promise<{ secret: string; uri: string }> {
  const secret = newSecret(20)
  await query('UPDATE users SET totp_secret_enc = $2, totp_enabled = false WHERE id = $1', [user.id, encrypt(secret)])
  return { secret, uri: otpauthUri(secret, user.email) }
}

export function newRecoveryCodes(): string[] {
  return Array.from({ length: 10 }, () => {
    const h = randomBytes(5).toString('hex')
    return `${h.slice(0, 5)}-${h.slice(5)}`
  })
}
const normCode = (c: string) => c.trim().toLowerCase().replace(/[^a-f0-9]/g, '')

export async function confirmTotpSetup(user: UserRow, code: string): Promise<string[]> {
  const fresh = await one<UserRow>('SELECT * FROM users WHERE id = $1', [user.id])
  if (!fresh?.totp_secret_enc) throw new AppError('BAD_REQUEST', 'Start two-factor setup first.')
  if (!totpValid(decrypt(fresh.totp_secret_enc), user.email, code)) throw new AppError('BAD_REQUEST', 'That code is not right. Check the time on your device and try again.')
  const codes = newRecoveryCodes()
  await tx(async (t) => {
    await t.rows('UPDATE users SET totp_enabled = true WHERE id = $1', [user.id])
    await t.rows('DELETE FROM recovery_codes WHERE user_id = $1', [user.id])
    for (const c of codes) await t.rows('INSERT INTO recovery_codes(user_id, code_hash) VALUES ($1,$2)', [user.id, hashSecret(`rc:${user.id}:${normCode(c)}`)])
  })
  await audit({ scope: userScope(user.id), actorType: 'user', actorId: user.id, actorLabel: user.handle, action: 'account.2fa_enabled' })
  return codes
}

export async function disableTotp(user: UserRow, password: string): Promise<void> {
  await confirmPassword(user, password)
  await tx(async (t) => {
    await t.rows('UPDATE users SET totp_enabled = false, totp_secret_enc = NULL WHERE id = $1', [user.id])
    await t.rows('DELETE FROM recovery_codes WHERE user_id = $1', [user.id])
  })
  await audit({ scope: userScope(user.id), actorType: 'user', actorId: user.id, actorLabel: user.handle, action: 'account.2fa_disabled' })
}

export async function regenerateRecoveryCodes(user: UserRow, password: string): Promise<string[]> {
  await confirmPassword(user, password)
  if (!user.totp_enabled) throw new AppError('BAD_REQUEST', 'Turn on two-factor first.')
  const codes = newRecoveryCodes()
  await tx(async (t) => {
    await t.rows('DELETE FROM recovery_codes WHERE user_id = $1', [user.id])
    for (const c of codes) await t.rows('INSERT INTO recovery_codes(user_id, code_hash) VALUES ($1,$2)', [user.id, hashSecret(`rc:${user.id}:${normCode(c)}`)])
  })
  return codes
}

export async function recoveryCodesLeft(userId: string): Promise<number> {
  return Number((await one<{ n: number }>('SELECT count(*)::int AS n FROM recovery_codes WHERE user_id = $1 AND used_at IS NULL', [userId]))?.n ?? 0)
}

export async function setEmailOtp(user: UserRow, enabled: boolean, password: string): Promise<void> {
  await confirmPassword(user, password)
  if (enabled && !user.email_verified_at) throw new AppError('EMAIL_UNVERIFIED', 'Verify your email before using emailed codes.')
  await query('UPDATE users SET email_otp_enabled = $2 WHERE id = $1', [user.id, enabled])
}

export async function sendEmailOtp(user: UserRow): Promise<void> {
  const rl = take(`otp:${user.id}`, 0.05, 3)
  if (!rl.ok) throw new AppError('RATE_LIMITED', 'Wait a minute before asking for another code.', { retry_after: rl.retryAfterSec })
  await query(`UPDATE email_tokens SET consumed_at = now() WHERE user_id = $1 AND purpose = 'otp' AND consumed_at IS NULL`, [user.id])
  const code = sixDigits()
  await query(`INSERT INTO email_tokens(user_id, purpose, token_hash, expires_at) VALUES ($1,'otp',$2, now() + interval '10 minutes')`, [user.id, hashSecret(`otp:${user.id}:${code}`)])
  await sendMail(user.email, 'Your Spreadcraft sign-in code', `Your sign-in code is ${code}. It expires in 10 minutes.`)
}

/** Second step of login: accepts an authenticator code, an emailed code, or a recovery code. Promotes the pending session. */
export async function completeMfa(sessionId: string, user: UserRow, codeIn: string): Promise<boolean> {
  const rl = take(`mfa:${user.id}`, 0.2, 8)
  if (!rl.ok) throw new AppError('RATE_LIMITED', 'Too many attempts. Wait a moment.', { retry_after: rl.retryAfterSec })
  const code = codeIn.trim()
  let ok = false
  if (/^\d{6}$/.test(code.replace(/\s/g, ''))) {
    const digits = code.replace(/\s/g, '')
    if (user.totp_enabled && user.totp_secret_enc && totpValid(decrypt(user.totp_secret_enc), user.email, digits)) ok = true
    if (!ok && user.email_otp_enabled) {
      const tok = await one<{ id: string; token_hash: string; attempts: number }>(
        `SELECT id, token_hash, attempts FROM email_tokens WHERE user_id = $1 AND purpose = 'otp' AND consumed_at IS NULL AND expires_at > now() ORDER BY created_at DESC LIMIT 1`,
        [user.id],
      )
      if (tok && tok.attempts < 5) {
        if (safeEqual(tok.token_hash, hashSecret(`otp:${user.id}:${digits}`))) {
          await query('UPDATE email_tokens SET consumed_at = now() WHERE id = $1', [tok.id])
          ok = true
        } else await query('UPDATE email_tokens SET attempts = attempts + 1 WHERE id = $1', [tok.id])
      }
    }
  } else if (normCode(code).length === 10) {
    const used = await one(
      `UPDATE recovery_codes SET used_at = now() WHERE id = (SELECT id FROM recovery_codes WHERE user_id = $1 AND code_hash = $2 AND used_at IS NULL LIMIT 1) RETURNING id`,
      [user.id, hashSecret(`rc:${user.id}:${normCode(code)}`)],
    )
    ok = !!used
  }
  if (!ok) return false
  await query(
    `UPDATE sessions SET mfa_pending = false, expires_at = now() + interval '30 days' WHERE id = $1`,
    [sessionId],
  )
  await query('UPDATE users SET last_auth_at = now() WHERE id = $1', [user.id])
  return true
}

// ------------------------------------------------------------------------------------------- profile etc.

export interface ProfilePatch { name?: string; locale?: string; timezone?: string; theme?: 'system' | 'light' | 'dark'; org_name?: string; role_title?: UserRow['role_title']; default_risk?: UserRow['default_risk']; notif_prefs?: Record<string, boolean> }

export const LOCALES = ['en', 'de', 'fr', 'es', 'hi'] as const
export const ROLE_TITLES = ['student', 'educator', 'developer', 'researcher'] as const

export async function updateProfile(userId: string, p: ProfilePatch): Promise<void> {
  const parsed = z.object({
    name: optName.optional(),
    locale: z.enum(LOCALES).optional(),
    timezone: z.string().min(1).max(60).refine((tz) => { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true } catch { return false } }, 'Unknown time zone').optional(),
    theme: z.enum(['system', 'light', 'dark']).optional(),
    org_name: z.string().trim().max(100).optional(),
    role_title: z.enum(['', ...ROLE_TITLES]).optional(),
    default_risk: z.enum(['cautious', 'balanced', 'aggressive']).optional(),
    notif_prefs: z.record(z.string(), z.boolean()).optional(),
  }).safeParse(p)
  if (!parsed.success) throw new AppError('BAD_REQUEST', parsed.error.issues[0]!.message)
  const sets: string[] = []
  const vals: unknown[] = [userId]
  for (const [k, v] of Object.entries(parsed.data)) {
    if (v === undefined) continue
    vals.push(k === 'notif_prefs' ? JSON.stringify(v) : v)
    sets.push(`${k} = $${vals.length}${k === 'notif_prefs' ? '::jsonb' : ''}`)
  }
  if (sets.length) await query(`UPDATE users SET ${sets.join(', ')} WHERE id = $1`, vals)
}

// ------------------------------------------------------------------------------------------ lifecycle

/** Deactivation keeps the data, signs the person out everywhere and stops their API keys (a key needs an active creator). */
export async function deactivateAccount(user: UserRow, password: string, ctx: ReqCtx = NO_CTX): Promise<void> {
  await confirmPassword(user, password)
  await query(`UPDATE users SET status = 'deactivated', deactivated_at = now() WHERE id = $1`, [user.id])
  await revokeAllSessions(user.id)
  await audit({ scope: userScope(user.id), actorType: 'user', actorId: user.id, actorLabel: user.handle, action: 'account.deactivate', ip: ctx.ip })
}

/** Deletion is immediate and permanent once the password is confirmed. */
export async function deleteAccount(user: UserRow, password: string, ctx: ReqCtx = NO_CTX): Promise<void> {
  await confirmPassword(user, password)
  const owns = await one<{ n: number }>(`SELECT count(*)::int AS n FROM workspaces w WHERE w.owner_id = $1 AND w.kind = 'team' AND (SELECT count(*) FROM workspace_members m WHERE m.workspace_id = w.id) > 1`, [user.id])
  if (owns && owns.n > 0) throw new AppError('CONFLICT', 'You own a team workspace that still has other members. Remove them or transfer it first.')
  await purgeUser(user.id)
  void ctx
}

/** Remove a user for good: their workspaces, scenarios, strategies, runs, keys and sessions go with the row. This cannot be undone. */
export async function purgeUser(userId: string): Promise<void> {
  await tx(async (t) => {
    const ws = await t.rows<{ id: string }>('SELECT id FROM workspaces WHERE owner_id = $1', [userId])
    for (const w of ws) await t.rows('DELETE FROM audit_log WHERE scope = $1', [`w:${w.id}`])
    await t.rows('DELETE FROM audit_log WHERE scope = $1', [userScope(userId)])
    await t.rows(`UPDATE audit_log SET actor_label = 'deleted account' WHERE actor_id = $1`, [userId])
    await t.rows('DELETE FROM users WHERE id = $1', [userId])
  })
}

/** Housekeeping: expired tokens and sessions, and accounts deactivated for over a year. */
export async function lifecycleSweep(now = new Date()): Promise<{ purgedDeactivated: number }> {
  const doomed = await query<{ id: string }>(`SELECT id FROM users WHERE status = 'deactivated' AND deactivated_at + interval '365 days' <= $1 AND NOT is_system`, [now])
  for (const u of doomed) await purgeUser(u.id)
  await query(`DELETE FROM email_tokens WHERE expires_at < $1::timestamptz - interval '7 days'`, [now])
  await query(`DELETE FROM sessions WHERE expires_at < $1::timestamptz - interval '7 days'`, [now])
  return { purgedDeactivated: doomed.length }
}

// ------------------------------------------------------------------------------------------------------- simulated OAuth

export type OAuthProvider = 'google' | 'github'

export async function freeHandle(t: Tx, seed: string): Promise<string> {
  const base = (seed.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 18) || 'user').padEnd(3, '0')
  for (let i = 0; i < 30; i++) {
    const h = i === 0 ? base : `${base}${randomBytes(2).toString('hex')}`
    if (!RESERVED.has(h) && !(await t.one('SELECT 1 AS x FROM users WHERE handle = $1', [h]))) return h
  }
  return `u${randomToken(8).toLowerCase().replace(/[^a-z0-9]/g, 'x')}`.slice(0, 24)
}

/**
 * Sign in with a provider identity (the build's simulated provider hands over an email it has "verified"). Accounts link by verified email
 * only; new accounts are created verified, with a password nobody knows until they use "Forgot password".
 */
export async function oauthSignIn(provider: OAuthProvider, subject: string, emailIn: string, nameIn: string, ctx: ReqCtx = NO_CTX): Promise<{ token: string; userId: string; created: boolean }> {
  const email = emailSchema.safeParse(emailIn)
  if (!email.success) throw new AppError('BAD_REQUEST', 'The provider did not return a valid email address.')
  const r = await tx(async (t) => {
    const linked = await t.one<{ user_id: string }>('SELECT user_id FROM oauth_accounts WHERE provider = $1 AND subject = $2', [provider, subject])
    let userId = linked?.user_id
    let created = false
    if (!userId) {
      const existing = await t.one<{ id: string }>('SELECT id FROM users WHERE email = $1', [email.data])
      if (existing) {
        userId = existing.id
        await t.rows('UPDATE users SET email_verified_at = COALESCE(email_verified_at, now()) WHERE id = $1', [userId])
      } else {
        const u = await createUserTx(t, { email: email.data, handle: await freeHandle(t, email.data.split('@')[0]!), name: nameIn.trim().slice(0, 100), passwordHash: '!', plan: null, verified: true })
        userId = u.id
        created = true
      }
      await t.rows('INSERT INTO oauth_accounts(provider, subject, user_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [provider, subject, userId])
    }
    const u = (await t.one<UserRow>('SELECT * FROM users WHERE id = $1', [userId]))!
    if (u.status !== 'active') await t.rows(`UPDATE users SET status = 'active', deactivated_at = NULL WHERE id = $1`, [userId])
    return { userId, created, mfa: u.totp_enabled || u.email_otp_enabled }
  })
  const s = await createSession(r.userId, ctx, { mfaPending: r.mfa })
  await audit({ scope: userScope(r.userId), actorType: 'user', actorId: r.userId, actorLabel: provider, action: r.created ? 'account.signup_oauth' : 'account.login_oauth', ip: ctx.ip, metadata: { provider } })
  return { token: s.token, userId: r.userId, created: r.created }
}

export async function listOauthAccounts(userId: string) {
  return query<{ provider: string; created_at: Date }>('SELECT provider, created_at FROM oauth_accounts WHERE user_id = $1 ORDER BY created_at', [userId])
}
