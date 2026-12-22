import { route } from '@/server/api'

export const dynamic = 'force-dynamic'

/** Liveness probe: the process answers. No data, no database. */
export const GET = route(async () => ({ status: 'ok' }), { perm: 'public', name: 'healthz' })
