import { route } from '@/server/api'
import { one } from '@/server/db'

export const dynamic = 'force-dynamic'

/** Liveness and readiness: the database answers. Reveals no data. */
export const GET = route(async () => {
  try {
    await one('SELECT 1')
    return { status: 'ok', database: 'up' }
  } catch {
    return { status: 503, body: { status: 'degraded', database: 'down' } }
  }
}, { perm: 'public', name: 'health' })
