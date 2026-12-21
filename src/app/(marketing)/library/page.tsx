import { LibraryList } from '@/components/app/library-list'
import { listLibrary } from '@/server/library'

export const metadata = { title: 'Library' }
export const dynamic = 'force-dynamic'

export default async function PublicLibrary({ searchParams }: { searchParams: Promise<{ kind?: string; q?: string }> }) {
  const sp = await searchParams
  const items = await listLibrary({ kind: sp.kind, q: sp.q })
  return (
    <section className="mx-auto max-w-[1180px] px-4 pb-16 pt-10 sm:px-5 md:pt-14">
      <h1 className="text-4xl font-semibold tracking-tight md:text-5xl">Library</h1>
      <p className="mt-4 max-w-2xl text-lg leading-relaxed text-ink-2">Curated strategies and scenarios. Run a scenario here without an account. Forking one into a workspace to change it needs one.</p>
      <div className="mt-8"><LibraryList items={items} sp={sp} basePath="/library" loginHref={(id) => `/login?next=${encodeURIComponent(`/library#${id}`)}`} /></div>
    </section>
  )
}
