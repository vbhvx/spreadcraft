import { Button } from '@/components/ui/button'
import { Badge, Meter, Panel, fmtDate } from '@/components/ui/bits'
import { getSubscription } from '@/server/billing'
import { requireViewer } from '@/server/session'
import { one } from '@/server/db'
import { periodOf } from '@/server/sims'
import { PLANS, PLAN_ORDER, money } from '@/lib/plans'
import { cancelPlanAction, changePlanAction, resumePlanAction } from '../actions'

export const metadata = { title: 'Subscription' }
export const dynamic = 'force-dynamic'

export default async function Subscription({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const v = await requireViewer()
  const sp = await searchParams
  const sub = await getSubscription(v.user.id)
  const cur = PLANS[sub.plan]
  const use = (await one<{ reqs: number; runs: number; seeds: number }>(
    `SELECT (SELECT count(*)::int FROM api_requests WHERE user_id = $1 AND created_at >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC') AS reqs,
            COALESCE((SELECT sum(runs)::int FROM usage_counters c JOIN workspaces w ON w.id = c.workspace_id WHERE w.owner_id = $1 AND c.period = $2), 0) AS runs,
            COALESCE((SELECT sum(batch_seeds)::int FROM usage_counters c JOIN workspaces w ON w.id = c.workspace_id WHERE w.owner_id = $1 AND c.period = $2), 0) AS seeds`, [v.user.id, periodOf()]))!
  return (
    <div className="max-w-4xl space-y-6">
      <p className="rounded border border-line bg-surface-2 p-3 text-sm text-ink-2">Billing is a simulation. No money moves, no card number is stored (only the brand and last four digits), and invoices are records inside this app. Play money is never sold on any plan. Add a card under Cards and invoices first (use 4242 4242 4242 4242), then choose a plan.</p>
      {sp.ok && <p role="status" className="rounded border border-ok/40 bg-ok-soft p-3 text-sm">{sp.ok}</p>}
      {sp.error && <p role="alert" className="rounded border border-err/40 bg-err-soft p-3 text-sm text-err">{sp.error}</p>}
      <Panel title="Current plan" action={<Badge tone="accent">{cur.name}</Badge>}>
        <p className="text-sm text-ink-2">
          {money(cur.priceCents)} a month. Period {fmtDate(sub.period_start, v.user.timezone)} to {fmtDate(sub.period_end, v.user.timezone)}.
          {sub.cancel_at_period_end && <> Ends at the period end, then moves to Free.</>}
          {sub.scheduled_plan && <> Moves to {PLANS[sub.scheduled_plan].name} at the period end.</>}
        </p>
        {sub.plan !== 'free' && (
          <div className="mt-3">{sub.cancel_at_period_end || sub.scheduled_plan ? <form action={resumePlanAction}><Button variant="secondary">Resume {cur.name}</Button></form> : <form action={cancelPlanAction}><Button variant="secondary">Cancel at period end</Button></form>}</div>
        )}
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <Meter label="Saved runs this month" used={use.runs} limit={cur.runsPerMonth} />
          <Meter label="Batch seeds this month" used={use.seeds} limit={cur.batchSeedsPerMonth} />
          <Meter label="API requests today" used={use.reqs} limit={cur.dailyRequests} />
        </div>
      </Panel>
      <div className="grid gap-4 md:grid-cols-3">
        {PLAN_ORDER.map((id) => {
          const p = PLANS[id]
          const here = id === sub.plan
          const up = PLAN_ORDER.indexOf(id) > PLAN_ORDER.indexOf(sub.plan)
          return (
            <section key={id} className={`rounded-lg border p-4 ${here ? 'border-accent' : 'border-line'} bg-surface`} aria-label={`${p.name} plan`}>
              <h2 className="font-semibold">{p.name} <span className="num ml-1 text-sm font-normal text-muted">{money(p.priceCents)}/mo</span></h2>
              <ul className="mt-2 space-y-1 text-sm text-ink-2">{p.features.map((f) => <li key={f}>{f}</li>)}</ul>
              <div className="mt-4">
                {here ? <p className="text-sm text-muted">Your plan</p> : (
                  <form action={changePlanAction}><input type="hidden" name="plan" value={id} /><Button variant={up ? 'primary' : 'secondary'} className="w-full">{up ? `Upgrade to ${p.name}` : `Switch to ${p.name} at period end`}</Button></form>
                )}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}
