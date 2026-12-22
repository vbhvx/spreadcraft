import Link from 'next/link'
import { LinkButton } from '@/components/ui/button'
import { getSession, signedInHome } from '@/server/session'

const LINKS = [['/explore', 'Explore'], ['/library', 'Library'], ['/pricing', 'Pricing'], ['/docs', 'Docs'], ['/about', 'About'], ['/contact', 'Contact']]

export function Wordmark({ href = '/' }: { href?: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-2 text-lg font-semibold tracking-tight" aria-label="Spreadcraft home">
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden><rect width="24" height="24" rx="6" fill="var(--ink)" /><path d="M5 8h9M5 12h14M5 16h7" stroke="var(--bg)" strokeWidth="2" strokeLinecap="round" /><circle cx="18" cy="7.5" r="2" fill="var(--accent)" /></svg>
      Spreadcraft
    </Link>
  )
}

export async function SiteHeader() {
  const s = await getSession().catch(() => null)
  const home = s && !s.mfaPending ? await signedInHome().catch(() => null) : null
  return (
    <header className="border-b border-line">
      <div className="mx-auto flex max-w-[1180px] flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-5">
        <Wordmark />
        <nav aria-label="Main" className="order-3 flex w-full min-w-0 max-w-full gap-5 overflow-x-auto text-sm md:order-none md:w-auto">
          {LINKS.map(([h, l]) => <Link key={h} href={h!} className="inline-flex min-h-9 items-center whitespace-nowrap text-ink-2 hover:text-ink">{l}</Link>)}
        </nav>
        <div className="flex items-center gap-2">
          {home ? <LinkButton href={home} className="h-9">Open app</LinkButton> : (
            <>
              <LinkButton href="/login" variant="ghost" className="h-9">Log in</LinkButton>
              <LinkButton href="/signup" className="h-9">Sign up</LinkButton>
            </>
          )}
        </div>
      </div>
    </header>
  )
}

export function EndCta({ text = 'Build a market, quote it, and see whether the maker survives.' }: { text?: string }) {
  return (
    <section className="border-t border-line bg-surface" aria-label="Get started">
      <div className="mx-auto flex max-w-[1180px] flex-wrap items-center justify-between gap-6 px-4 py-12 sm:px-5 sm:py-14">
        <p className="max-w-lg text-2xl font-semibold leading-snug tracking-tight">{text}</p>
        <div className="flex gap-3">
          <LinkButton href="/signup" className="h-11 px-6">Sign up</LinkButton>
          <LinkButton href="/login" variant="secondary" className="h-11 px-6">Log in</LinkButton>
        </div>
      </div>
    </section>
  )
}

export function SiteFooter() {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto flex max-w-[1180px] flex-wrap justify-between gap-8 px-4 py-10 text-sm sm:px-5">
        <div className="max-w-sm"><p className="font-semibold">Spreadcraft</p><p className="mt-2 text-muted">A market-making simulator for prediction markets. Every market, trader and dollar is synthetic and simulated. Simulation; not advice. Results show mechanics, not what would happen in a real market.</p></div>
        <nav aria-label="Footer" className="grid grid-cols-2 gap-x-12 gap-y-1 text-ink-2">
          {[['/explore', 'Explore'], ['/library', 'Library'], ['/pricing', 'Pricing'], ['/docs', 'Documentation'], ['/about', 'About'], ['/contact', 'Contact'], ['/login', 'Log in'], ['/signup', 'Sign up']].map(([h, l]) => <Link key={h} href={h!} className="inline-flex min-h-9 items-center hover:text-ink">{l}</Link>)}
        </nav>
      </div>
    </footer>
  )
}
