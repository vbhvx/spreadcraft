import Link from 'next/link'
import { Sparkline } from '@/components/marketing/sparkline'
import { LinkButton } from '@/components/ui/button'
import { previewOf } from '@/lib/examples'
import { usd } from '@/lib/format'
import { listLibrary } from '@/server/library'

export const metadata = { title: 'Explore example scenarios' }
export const dynamic = 'force-dynamic'

export default async function Explore() {
  const items = await listLibrary({ kind: 'scenario' })
  return (
    <section className="mx-auto max-w-[1180px] px-4 pb-16 pt-10 sm:px-5 md:pt-14">
      <h1 className="max-w-3xl text-4xl font-semibold tracking-tight md:text-5xl">Example markets you can play back.</h1>
      <p className="mt-4 max-w-2xl text-lg leading-relaxed text-ink-2">Each one is a scenario with a fixed seed, so you see exactly what everyone else sees. Open one to play, pause and scrub it, and swap the strategy. No account needed. The numbers on each card come from the real engine.</p>
      <ul className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        {items.map((i) => {
          const p = previewOf(i)
          return (
            <li key={i.id} className="flex flex-col rounded-lg border border-line bg-surface p-5 transition-transform hover:-translate-y-0.5">
              <Sparkline values={p.spark} label={`Mid price over the run of ${i.title}`} />
              <h2 className="mt-3 text-lg font-semibold tracking-tight"><Link href={`/explore/${i.id}`} className="hover:underline">{i.title}</Link></h2>
              <p className="mt-1 flex-1 text-sm leading-relaxed text-ink-2">{i.blurb}</p>
              <dl className="num mt-3 grid grid-cols-2 gap-2 text-sm">
                <div className="rounded-md border border-line px-2 py-1"><dt className="font-sans text-xs text-muted">Tight, 2 ticks</dt><dd className={p.baseline >= 0 ? 'text-ok' : 'text-err'}>{usd(p.baseline, true)}</dd></div>
                <div className="rounded-md border border-line px-2 py-1"><dt className="font-sans text-xs text-muted">Wide, 8 ticks</dt><dd className={p.wide >= 0 ? 'text-ok' : 'text-err'}>{usd(p.wide, true)}</dd></div>
              </dl>
              <p className="mt-1 text-xs text-muted">Seed {i.seed}, {p.events.toLocaleString('en-US')} events</p>
              <LinkButton href={`/explore/${i.id}`} variant="secondary" className="mt-3 h-10">Play it back</LinkButton>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
