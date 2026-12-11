import { randomBytes } from 'node:crypto'
import { z } from 'zod'
import { audit, userScope } from './audit'
import { hashSecret, randomToken, safeEqual } from './crypto'
import { one, query, tx } from './db'
import { AppError } from './errors'
import { confirmPassword } from './identity'
import type { UserRow } from './identity'
import { take } from './ratelimit'
import { KEY_SCOPES } from '@/lib/plans'
import type { KeyScope } from '@/lib/plans'

export interface ApiKeyRow { id: string; user_id: string; workspace_id: string; name: string; prefix: string; scopes: KeyScope[]; expires_at: Date | null; last_used_at: Date | null; revoked_at: Date | null; created_at: Date }
export interface KeyAuth { keyId: string; userId: string; workspaceId: string; name: string; scopes: KeyScope[] }

const nameSchema = z.string().trim().min(1, 'Name the key.').max(60)
export const MAX_ACTIVE_KEYS = 10
export const KEY_PREFIX = 'spk_live_'
const KEY = /^spk_live_([0-9a-f]{8})_([A-Za-z0-9_-]{20,})$/

/** Create a key. It needs a verified email and the account password (step-up). The secret is returned once; only a keyed hash is stored. */
export async function createApiKey(user: UserRow, workspaceId: string, name: string, scopes: string[], password: string, expiresInDays?: number): Promise<{ key: string; row: ApiKeyRow }> {
  if (!user.email_verified_at) throw new AppError('EMAIL_UNVERIFIED', 'Verify your email before creating API keys.')
  await confirmPassword(user, password)
  const n = nameSchema.safeParse(name)
  if (!n.success) throw new AppError('BAD_REQUEST', n.error.issues[0]!.message)
  const sc = [...new Set(scopes)].filter((s): s is KeyScope => (KEY_SCOPES as string[]).includes(s))
  if (!sc.length) throw new AppError('BAD_REQUEST', 'Choose at least one scope.')
  if (expiresInDays !== undefined && (!Number.isInteger(expiresInDays) || expiresInDays < 1 || expiresInDays > 365)) throw new AppError('BAD_REQUEST', 'Expiry is 1 to 365 days.')
  const prefix = randomBytes(4).toString('hex')
  const secret = randomToken(24)
  const row = await tx(async (t) => {
    await t.rows('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [user.id])
    const active = (await t.one<{ n: number }>('SELECT count(*)::int AS n FROM api_keys WHERE user_id = $1 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > now())', [user.id]))!.n
    if (active >= MAX_ACTIVE_KEYS) throw new AppError('CONFLICT', `An account holds at most ${MAX_ACTIVE_KEYS} active keys. Revoke one first.`)
    return (await t.one<ApiKeyRow>(
      `INSERT INTO api_keys(user_id, workspace_id, name, prefix, key_hash, scopes, expires_at) VALUES ($1,$7,$2,$3,$4,$5, CASE WHEN $6::int IS NULL THEN NULL ELSE now() + ($6::int * interval '1 day') END)
       RETURNING id, user_id, workspace_id, name, prefix, scopes, expires_at, last_used_at, revoked_at, created_at`,
      [user.id, n.data, prefix, hashSecret(secret), sc, expiresInDays ?? null, workspaceId],
    ))!
  })
  await audit({ scope: userScope(user.id), actorType: 'user', actorId: user.id, actorLabel: user.handle, action: 'api_key.create', target: prefix, metadata: { name: n.data, scopes: sc } })
  return { key: `${KEY_PREFIX}${prefix}_${secret}`, row }
}

export const listApiKeys = (userId: string, workspaceId?: string) =>
  query<ApiKeyRow>('SELECT id, user_id, workspace_id, name, prefix, scopes, expires_at, last_used_at, revoked_at, created_at FROM api_keys WHERE user_id = $1 AND ($2::uuid IS NULL OR workspace_id = $2) ORDER BY created_at DESC', [userId, workspaceId ?? null])

export async function revokeApiKey(user: UserRow, keyId: string, password: string): Promise<void> {
  await confirmPassword(user, password)
  const r = await one<{ prefix: string }>('UPDATE api_keys SET revoked_at = now() WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL RETURNING prefix', [keyId, user.id])
  if (!r) throw new AppError('NOT_FOUND', 'Key not found or already revoked.')
  await audit({ scope: userScope(user.id), actorType: 'user', actorId: user.id, actorLabel: user.handle, action: 'api_key.revoke', target: r.prefix })
}

/** Destructive, so it asks for the password again. Returns how many keys stopped working. */
export async function revokeAllApiKeys(user: UserRow, password: string): Promise<number> {
  await confirmPassword(user, password)
  const r = await query('UPDATE api_keys SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL RETURNING id', [user.id])
  await audit({ scope: userScope(user.id), actorType: 'user', actorId: user.id, actorLabel: user.handle, action: 'api_key.revoke_all', metadata: { count: r.length } })
  return r.length
}

/** Authenticate an Authorization header. A key stops working when it is revoked or expired, or when its owner's account is not active. */
export async function authenticateKey(header: string | null): Promise<(KeyAuth & { user: UserRow }) | null> {
  const m = header && /^Bearer\s+(\S+)$/i.exec(header)
  const k = m && KEY.exec(m[1]!)
  if (!k) return null
  const lim = take(`keyauth:${k[1]}`, 20, 120)
  if (!lim.ok) throw new AppError('RATE_LIMITED', 'Too many requests with this key.', { retry_after: lim.retryAfterSec })
  const row = await one<{ key_id: string; key_hash: string; key_name: string; key_scopes: KeyScope[]; key_ws: string; key_last_used_at: Date | null } & UserRow>(
    `SELECT k.id AS key_id, k.key_hash, k.name AS key_name, k.scopes AS key_scopes, k.workspace_id AS key_ws, k.last_used_at AS key_last_used_at, u.*
       FROM api_keys k JOIN users u ON u.id = k.user_id
      WHERE k.prefix = $1 AND k.revoked_at IS NULL AND (k.expires_at IS NULL OR k.expires_at > now()) AND u.status = 'active'`,
    [k[1]],
  )
  if (!row || !safeEqual(row.key_hash, hashSecret(k[2]!))) return null
  if (!row.key_last_used_at || Date.now() - row.key_last_used_at.getTime() > 60_000) await query('UPDATE api_keys SET last_used_at = now() WHERE id = $1', [row.key_id])
  const { key_id, key_hash: _h, key_name, key_scopes, key_ws, key_last_used_at: _l, ...user } = row
  return { keyId: key_id, userId: user.id, workspaceId: key_ws, name: key_name, scopes: key_scopes, user: user as UserRow }
}
