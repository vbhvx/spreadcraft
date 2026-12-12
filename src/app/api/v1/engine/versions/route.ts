import { route } from '@/server/api'
import { getEngineVersions } from '@/server/sims'

export const dynamic = 'force-dynamic'

export const GET = route(async () => ({ data: (await getEngineVersions()).map((v) => ({ version: v.version, status: v.status, notes: v.notes, releasedAt: v.released_at.toISOString() })) }), { perm: 'public', name: 'engine.versions' })
