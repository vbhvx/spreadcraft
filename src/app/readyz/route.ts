import { route } from '@/server/api'
import { one } from '@/server/db'

export const dynamic = 'force-dynamic'

/** Readiness probe: the database answers. */
export const GET = route(async () => {
  try {
    await one('SELECT 1 AS ok')
    return { status: 'ready' }
  } catch {
    return { status: 503, body: { status: 'database unreachable' } }
  }
}, { perm: 'public', name: 'readyz' })
