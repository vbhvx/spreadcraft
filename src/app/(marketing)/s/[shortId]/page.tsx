import Link from 'next/link'
import { notFound } from 'next/navigation'
import { PublicRunner } from '@/components/marketing/public-runner'
import { LinkButton } from '@/components/ui/button'
import { getShared } from '@/server/sims'
import { getSession } from '@/server/session'
import { forkSharedAction } from '@/app/(app)/w/[ws]/simulator/actions'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Shared scenario' }

export default async function SharedRunner({ params }: { params: Promise<{ shortId: string }> }) {
  const { shortId } = await params
  const sh = await getShared(shortId)
  if (!sh) notFound()
  if (sh.gone) {
    return (
      <section className="mx-auto max-w-xl px-4 py-20 text-center" role="alert">
        <h1 className="text-3xl font-semibold tracking-tight">This link has expired.</h1>
        <p className="mt-3 text-ink-2">The person who shared this scenario set it to stop working. Ask them for a new link, or look at the examples.</p>
        <LinkButton href="/explore" className="mt-6">See examples</LinkButton>
      </section>
    )
  }
  const s = await getSession().catch(() => null)
  const loggedIn = !!s && !s.mfaPending
  return (
    <section className="mx-auto max-w-[1380px] px-4 pb-16 pt-8 sm:px-5">
      <p className="mb-3 text-sm text-muted">Shared by {sh.author}. Anyone with this link can run it. <Link href="/docs/quick-start" className="text-accent underline">How it works</Link></p>
      <PublicRunner heading={sh.name} scenario={sh.params} seed={sh.seed} fork={{ shortId, loggedIn, loginHref: `/login?next=${encodeURIComponent(`/s/${shortId}`)}`, action: loggedIn ? forkSharedAction : undefined }} />
    </section>
  )
}
