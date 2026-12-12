import { readJson, route } from '@/server/api'
import { revokeApiKey } from '@/server/apikeys'
import { AppError } from '@/server/errors'

export const dynamic = 'force-dynamic'

/** DELETE /api/v1/keys/{id} { password }: revokes the key at once. */
export const DELETE = route<{ id: string }>(async (c) => {
  const b = (await readJson(c.req)) as { password?: string }
  if (!b.password) throw new AppError('BAD_REQUEST', 'Send { "password" } to confirm.')
  await revokeApiKey(c.p.user, c.params.id, b.password)
  return new Response(null, { status: 204 })
}, { perm: 'member', name: 'keys.revoke' })
