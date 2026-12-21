import Link from 'next/link'

export const metadata = { title: 'About' }

const POINTS: Array<[string, string]> = [
  ['What a market maker does.', 'Every market needs someone ready to buy and sell. A market maker posts a bid and an ask around its estimate of the probability, earns the gap when both sides trade, and bleeds when someone who knows more picks off a stale quote.'],
  ['Why it is hard to learn from theory.', 'The interesting behaviour only appears when many things interact: adverse selection, inventory piling up on the wrong side, a price that must jump to 0 or 1 at the end. Spreadcraft lets you run it, watch it, and change one thing at a time.'],
  ['The same seed, a different choice.', 'Every random draw comes from a seed. Keep the seed, change the spread, and the market is identical, so any difference in the result is caused by your change. Educators can fix a seed so a whole class sees the same market.'],
  ['What it teaches.', 'Spread against fill rate, inventory skew, exposure limits, kill switches, why quotes widen near resolution, and how to read profit as spread captured against inventory and settlement.'],
  ['Honest about being a simulation.', 'Markets, traders and money are all synthetic. The traders are simple statistical agents, not calibrated to any real venue. Results show mechanics, not what would happen with real money, and nothing here is advice.'],
]

export default function About() {
  return (
    <section className="mx-auto max-w-[1180px] px-4 pb-16 pt-10 sm:px-5 md:pt-14">
      <h1 className="max-w-3xl text-4xl font-semibold leading-tight tracking-tight md:text-5xl">Market making is easier to understand when you can rerun it.</h1>
      <p className="mt-5 max-w-2xl text-lg leading-relaxed text-ink-2">Spreadcraft is a simulator for the person who stands ready to buy and sell in a prediction market. It is built for students, educators, developers and researchers who want to see the mechanics, not for anyone who wants to trade.</p>
      <dl className="mt-12 grid gap-px overflow-hidden rounded-lg border border-line bg-line md:grid-cols-2">
        {POINTS.map(([t, d]) => <div key={t} className="bg-bg p-6"><dt className="text-lg font-medium">{t}</dt><dd className="mt-2 leading-relaxed text-ink-2">{d}</dd></div>)}
      </dl>
      <p className="mt-10 text-ink-2">Read the details in <Link href="/docs/quote-model" className="text-accent underline">the quote model</Link>, <Link href="/docs/order-book" className="text-accent underline">the order book rules</Link> and <Link href="/docs/determinism" className="text-accent underline">how seeds work</Link>.</p>
    </section>
  )
}
