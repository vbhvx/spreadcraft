import { z } from 'zod'
import { readJson, route } from '@/server/api'
import { apiWorkspace, iso } from '@/server/apictx'
import { createApiKey, listApiKeys } from '@/server/apikeys'
import { AppError } from '@/server/errors'

export const dynamic = 'force-dynamic'

const body = z.object({ name: z.string().min(1), scopes: z.array(z.string()).min(1), password: z.string().min(1), expiresInDays: z.number().int().optional() })

/** GET /api/v1/keys?workspace=: your keys for that workspace (prefix and scopes only; the secret is shown once). Browser session only. */
export const GET = route(async (c) => {
  const ws = await apiWorkspace(c)
  return { data: (await listApiKeys(c.p.userId, ws.id)).map((k) => ({ id: k.id, name: k.name, prefix: `spk_live_${k.prefix}`, scopes: k.scopes, created_at: iso(k.created_at), last_used_at: iso(k.last_used_at), expires_at: iso(k.expires_at), revoked_at: iso(k.revoked_at) })) }
}, { perm: 'member', name: 'keys.list' })

/** POST /api/v1/keys?workspace=: needs a verified email and your password. Scopes: read, run, write. The key works in that workspace only. */
export const POST = route(async (c) => {
  const ws = await apiWorkspace(c)
  const b = body.safeParse(await readJson(c.req))
  if (!b.success) throw new AppError('BAD_REQUEST', 'Send { "name", "scopes", "password" }.')
  const k = await createApiKey(c.p.user, ws.id, b.data.name, b.data.scopes, b.data.password, b.data.expiresInDays)
  return { status: 201, body: { id: k.row.id, key: k.key, scopes: k.row.scopes, workspace: ws.slug, note: 'Store the key now. It is not shown again.' } }
}, { perm: 'member', name: 'keys.create' })
