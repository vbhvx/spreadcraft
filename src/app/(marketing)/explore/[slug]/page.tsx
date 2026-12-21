import { notFound } from 'next/navigation'
import { PublicRunner } from '@/components/marketing/public-runner'
import { getLibraryItem } from '@/server/library'
import { getSession } from '@/server/session'
import { scenarioSchema } from '@/engine'

export const dynamic = 'force-dynamic'
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  return { title: (await getLibraryItem((await params).slug))?.title ?? 'Example' }
}

export default async function ExampleRunner({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const item = await getLibraryItem(slug)
  if (!item || item.kind !== 'scenario') notFound()
  const s = await getSession().catch(() => null)
  return (
    <section className="mx-auto max-w-[1380px] px-4 pb-16 pt-8 sm:px-5">
      <PublicRunner heading={item.title} scenario={scenarioSchema.parse(item.params)} seed={item.seed} fork={{ loggedIn: !!s && !s.mfaPending, loginHref: `/login?next=${encodeURIComponent('/library')}` }} />
    </section>
  )
}
