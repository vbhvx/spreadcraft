import Link from 'next/link'
import { HeroSim } from '@/components/marketing/hero-sim'
import { LinkButton } from '@/components/ui/button'
import { tutorialPair } from '@/lib/demo'
import { usd } from '@/lib/format'
import { ENGINE_VERSION, COLS, computeQuotes, strategySchema } from '@/engine'


export default function Landing() {
  const { baseline: b, wide: w } = tutorialPair()
  const skew = computeQuotes(strategySchema.parse({ baseSpreadTicks: 8, riskAversion: 1, quoteSize: 10, maxInventory: 100 }), { fair: 50, inventory: 50, avgEntry: 50, elapsed: 0, sigma: 0, foreignBid: 0, foreignAsk: 100 })
  return (
    <>
      <section className="mx-auto max-w-[1180px] px-4 pb-14 pt-10 sm:px-5 md:pt-14" aria-labelledby="hero-h">
        <div className="grid items-end gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
          <div>
            <p className="text-sm font-medium text-accent">Market-making simulator for prediction markets</p>
            <h1 id="hero-h" className="mt-3 text-4xl font-semibold leading-[1.05] tracking-tight md:text-5xl">Quote a market. See if the maker survives.</h1>
            <p className="mt-4 max-w-md text-lg leading-relaxed text-ink-2">Post a bid and an ask around an event&apos;s probability, earn the spread, and find out what informed traders do to a tight quote. A {(b.events.length / COLS).toLocaleString('en-US')}-event hour runs in your browser in a blink, and the same seed always plays back the same.</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <LinkButton href="/signup" className="h-11 px-6">Sign up</LinkButton>
              <LinkButton href="/login" variant="secondary" className="h-11 px-6">Log in</LinkButton>
              <LinkButton href="/explore" variant="ghost" className="h-11 px-4">Try an example</LinkButton>
            </div>
            <p className="mt-5 text-sm text-muted">Everything is synthetic: simulated markets, simulated traders, simulated money. No account is needed to try an example.</p>
          </div>
          <HeroSim />
        </div>
      </section>

      <section className="border-t border-line bg-surface" aria-labelledby="same-seed">
        <div className="mx-auto grid max-w-[1180px] gap-8 px-4 py-14 sm:px-5 md:grid-cols-2 md:py-16">
          <div>
            <h2 id="same-seed" className="text-3xl font-semibold tracking-tight">One seed, two spreads.</h2>
            <p className="mt-3 max-w-md leading-relaxed text-ink-2">The baseline quotes two ticks wide and fills constantly. Informed traders know where the price is going, so it buys before drops and sells before rises. Widen the spread to eight ticks and rerun with seed 42: the market is identical, so the whole difference is your change.</p>
            <p className="mt-4"><Link href="/docs/quick-start" className="text-accent underline">Follow the tutorial</Link></p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2" role="group" aria-label="The same seed with two spreads">
            {([['Baseline, 2 ticks', b], ['Widened, 8 ticks', w]] as const).map(([label, r]) => (
              <div key={label} className="rounded-lg border border-line bg-bg p-4">
                <p className="text-sm text-muted">{label}</p>
                <p className={`num mt-1 text-3xl font-semibold ${r.summary.pnl.total >= 0 ? 'text-ok' : 'text-err'}`}>{usd(r.summary.pnl.total, true)}</p>
                <dl className="num mt-3 space-y-1 text-sm">
                  <div className="flex justify-between"><dt className="text-muted">Fills</dt><dd>{r.summary.fills.count}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted">Spread captured</dt><dd>{usd(r.summary.pnl.spreadCapture, true)}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted">Inventory marked</dt><dd>{usd(r.summary.pnl.inventory, true)}</dd></div>
                  <div className="flex justify-between"><dt className="text-muted">Adverse, 10 s</dt><dd>{r.summary.adverse.ticks10s.toFixed(2)} ticks</dd></div>
                </dl>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-[1180px] px-4 py-14 sm:px-5 md:py-16" aria-labelledby="quote-h">
        <div className="grid gap-8 md:grid-cols-2">
          <div className="rounded-lg border border-line bg-surface p-5">
            <p className="text-sm text-muted">Long 50 YES of a 100 cap, fair value 50, eight-tick spread, risk aversion 1</p>
            <div className="num mt-3 grid grid-cols-2 gap-3 text-center">
              <div className="rounded-md bg-bid-soft p-3"><p className="text-xs text-bid">▲ Bid</p><p className="text-2xl font-semibold text-bid">{(skew.bids[0]!.price / 100).toFixed(2)}</p><p className="text-xs text-muted">{skew.bids[0]!.size} shares</p></div>
              <div className="rounded-md bg-ask-soft p-3"><p className="text-xs text-ask">▼ Ask</p><p className="text-2xl font-semibold text-ask">{(skew.asks[0]!.price / 100).toFixed(2)}</p><p className="text-xs text-muted">{skew.asks[0]!.size} shares</p></div>
            </div>
          </div>
          <div>
            <h2 id="quote-h" className="text-3xl font-semibold tracking-tight">Inventory pushes your quotes away.</h2>
            <p className="mt-3 max-w-md leading-relaxed text-ink-2">Holding shares you would rather not hold moves both quotes down, so the next fill is more likely to sell and less likely to add. The size on the growing side shrinks too. The rule is a few lines of arithmetic, written out with worked cases in the docs.</p>
            <p className="mt-4"><Link href="/docs/quote-model" className="text-accent underline">Read the quote model</Link></p>
          </div>
        </div>
      </section>

      <section className="border-t border-line bg-surface" aria-labelledby="who-h">
        <div className="mx-auto max-w-[1180px] px-4 py-14 sm:px-5 md:py-16">
          <h2 id="who-h" className="text-3xl font-semibold tracking-tight">Run it, replay it, share it.</h2>
          <ul className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {[
              ['Students', 'Open the tutorial, lose to informed traders on purpose, then fix it.'],
              ['Educators', 'Fix the seed, share one link, and every student sees the same market. Compare their forks.'],
              ['Developers', 'Post strategy parameters and a range of seeds to the API and read back the P&L distribution.'],
              ['Researchers', 'Sweep spread against risk aversion and read the heatmap of profit.'],
            ].map(([t, d]) => <li key={t} className="rounded-lg border border-line bg-bg p-5"><h3 className="font-semibold">{t}</h3><p className="mt-2 text-sm leading-relaxed text-ink-2">{d}</p></li>)}
          </ul>
        </div>
      </section>

      <section className="mx-auto max-w-[1180px] px-4 py-14 sm:px-5 md:py-16" aria-labelledby="det-h">
        <div className="grid items-center gap-8 md:grid-cols-2">
          <div>
            <h2 id="det-h" className="text-3xl font-semibold tracking-tight">The same inputs give the same log.</h2>
            <p className="mt-3 max-w-md leading-relaxed text-ink-2">Every run shows a fingerprint of its event log. Saved runs keep their inputs and that fingerprint; the log is regenerated on demand and checked against it. Time is simulated event time, never the wall clock.</p>
            <p className="mt-4"><Link href="/docs/determinism" className="text-accent underline">How determinism works</Link></p>
          </div>
          <pre className="num overflow-x-auto rounded-lg border border-line bg-surface p-5 text-[13px] leading-6 text-ink-2" tabIndex={0}>{`engine        ${ENGINE_VERSION}
scenario      baseline, 3,600 s
strategy      baseline, 2 ticks
seed          42
events        ${(b.events.length / COLS).toLocaleString('en-US')}
fingerprint   ${b.hash}`}</pre>
        </div>
      </section>

      <section className="border-t border-line bg-surface" aria-labelledby="more-h">
        <div className="mx-auto max-w-[1180px] px-4 py-14 sm:px-5">
          <h2 id="more-h" className="text-2xl font-semibold tracking-tight">Everything is public to read</h2>
          <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[['/explore', 'Explore', 'Example scenarios you can play back.'], ['/library', 'Library', 'Curated strategies and scenarios to fork.'], ['/pricing', 'Pricing', 'A free plan and two paid tiers.'], ['/about', 'About', 'What market making is and what this teaches.'], ['/contact', 'Contact', 'Write to us.'], ['/docs', 'Documentation', 'Quick start, the quote model, order book rules, the API.']].map(([h, t, d]) => (
              <li key={h}><Link href={h!} className="block rounded-lg border border-line bg-bg p-4 hover:border-line-strong"><span className="font-medium">{t}</span><span className="mt-1 block text-sm text-ink-2">{d}</span></Link></li>
            ))}
          </ul>
        </div>
      </section>
    </>
  )
}
