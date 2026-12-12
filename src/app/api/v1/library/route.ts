import { route } from '@/server/api'
import { listLibrary } from '@/server/library'

export const dynamic = 'force-dynamic'

/** GET /api/v1/library?kind=&tag=&q=: curated strategies and scenarios. Public. */
export const GET = route(async (c) => ({ data: await listLibrary({ kind: c.url.searchParams.get('kind') ?? undefined, tag: c.url.searchParams.get('tag') ?? undefined, q: c.url.searchParams.get('q') ?? undefined }) }), { perm: 'public', name: 'library.list' })
