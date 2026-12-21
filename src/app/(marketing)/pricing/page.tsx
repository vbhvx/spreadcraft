import { LinkButton } from '@/components/ui/button'
import { PLANS, PLAN_ORDER, money } from '@/lib/plans'

export const metadata = { title: 'Pricing' }

const ROWS: Array<[string, (id: keyof typeof PLANS) => string]> = [
  ['Saved runs a month', (id) => PLANS[id].runsPerMonth.toLocaleString('en-US')],
  ['Batch seeds a month', (id) => PLANS[id].batchSeedsPerMonth.toLocaleString('en-US')],
  ['Seeds in one batch', (id) => String(PLANS[id].batchMax)],
  ['Simulations in one sweep', (id) => PLANS[id].sweepRuns.toLocaleString('en-US')],
  ['Scenarios and strategies', (id) => `${PLANS[id].scenarios} each`],
  ['People per workspace', (id) => String(PLANS[id].members)],
  ['API requests a day', (id) => PLANS[id].dailyRequests.toLocaleString('en-US')],
]

export default function Pricing() {
  return (
    <section className="mx-auto max-w-[1180px] px-4 pb-16 pt-10 sm:px-5 md:pt-14">
      <h1 className="text-4xl font-semibold tracking-tight md:text-5xl">Free to learn. Pay for room.</h1>
      <p className="mt-4 max-w-2xl text-lg leading-relaxed text-ink-2">Every plan runs the full simulator in your browser, as often as you like, with every parameter. The plans differ in how much you can save and how many seeds you can run on the server. Billing is simulated: no money moves.</p>
      <div className="mt-10 grid gap-5 md:grid-cols-3">
        {PLAN_ORDER.map((id) => {
          const p = PLANS[id]
          return (
            <section key={id} aria-label={`${p.name} plan`} className={`flex flex-col rounded-lg border bg-surface p-6 ${id === 'pro' ? 'border-accent' : 'border-line'}`}>
              <h2 className="text-xl font-semibold">{p.name}</h2>
              <p className="mt-1 text-sm text-ink-2">{p.blurb}</p>
              <p className="mt-5"><span className="num text-4xl font-semibold">{money(p.priceCents)}</span><span className="text-sm text-muted"> a month, simulated</span></p>
              <ul className="mt-5 flex-1 space-y-1.5 text-sm text-ink-2">{p.features.map((f) => <li key={f}>{f}</li>)}</ul>
              <LinkButton href={`/signup?plan=${id}`} variant={id === 'pro' ? 'primary' : 'secondary'} className="mt-6 w-full">{id === 'free' ? 'Start free' : `Choose ${p.name}`}</LinkButton>
            </section>
          )
        })}
      </div>
      <div className="mt-12 overflow-x-auto" tabIndex={0} role="region" aria-label="Plan limits table">
        <table className="w-full min-w-[34rem] text-sm">
          <caption className="mb-3 text-left text-lg font-semibold">Limits side by side</caption>
          <thead><tr><th scope="col" className="py-2 text-left font-medium text-muted">Limit</th>{PLAN_ORDER.map((id) => <th key={id} scope="col" className="py-2 text-right font-medium">{PLANS[id].name}</th>)}</tr></thead>
          <tbody>{ROWS.map(([label, f]) => <tr key={label} className="border-t border-line"><th scope="row" className="py-2.5 text-left font-normal text-ink-2">{label}</th>{PLAN_ORDER.map((id) => <td key={id} className="num py-2.5 text-right">{f(id)}</td>)}</tr>)}</tbody>
        </table>
      </div>
      <p className="mt-6 max-w-2xl text-sm text-muted">Choosing a plan takes you to sign up with that plan noted. You start on Free and switch in Settings, Billing, with a simulated card (4242 4242 4242 4242 works).</p>
    </section>
  )
}
