import Link from 'next/link'
import { Badge, PageHead, Panel, Table, Td, Th, fmtDate } from '@/components/ui/bits'
import { LinkButton } from '@/components/ui/button'
import { ActionForm, Field, Input, Textarea } from '@/components/ui/form'
import { plusMinusTone, usd } from '@/lib/format'
import { requireWorkspace } from '@/server/session'
import { getScenario, listRuns } from '@/server/sims'
import { WS_RANK } from '@/lib/plans'
import { deleteScenarioAction, forkScenarioAction, saveScenarioAction, shareScenarioAction, unshareScenarioAction } from '../../actions'

export const metadata = { title: 'Scenario' }
export const dynamic = 'force-dynamic'

export default async function ScenarioPage({ params }: { params: Promise<{ ws: string; id: string }> }) {
  const p = await params
  const { viewer: v, ws } = await requireWorkspace(p.ws)
  const s = await getScenario(ws, p.id)
  const runs = await listRuns(ws, { scenarioId: s.id, limit: 10 })
  const base = `/w/${ws.slug}`
  const can = WS_RANK[ws.role] >= WS_RANK.member
  const hidden = <><input type="hidden" name="ws" value={ws.slug} /><input type="hidden" name="id" value={s.id} /></>
  return (
    <>
      <PageHead title={s.name} sub={`Scenario ${s.id}. Version ${s.version}. Engine ${s.engine_version}.`} action={<LinkButton href={`${base}/simulator?scenario=${s.id}&seed=${s.seed}`}>Open in simulator</LinkButton>} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Panel title="Edit">
          <ActionForm action={saveScenarioAction} submit={can ? 'Save changes' : undefined} hideSubmit={!can} keep>
            {hidden}<input type="hidden" name="version" value={s.version} />
            <Field label="Name" htmlFor="n"><Input id="n" name="name" defaultValue={s.name} required maxLength={80} disabled={!can} /></Field>
            <Field label="Default seed" htmlFor="seed"><Input id="seed" name="seed" inputMode="numeric" defaultValue={String(s.seed)} disabled={!can} /></Field>
            <Field label="Parameters (JSON)" htmlFor="p" hint="Saving checks the values against the engine's limits. If someone else saved first you get a conflict and nothing changes."><Textarea id="p" name="params" rows={18} className="num text-xs" defaultValue={JSON.stringify(s.params, null, 2)} disabled={!can} /></Field>
          </ActionForm>
        </Panel>
        <div className="space-y-6">
          <Panel title="Share and fork">
            <div className="space-y-3 text-sm">
              <p>Visibility: <Badge tone={s.visibility === 'private' ? 'neutral' : 'info'}>{s.visibility === 'link' ? 'shared by link' : s.visibility}</Badge></p>
              {s.short_id ? (
                <>
                  <p>Public link: <Link href={`/s/${s.short_id}`} className="num break-all text-accent underline">/s/{s.short_id}</Link>{s.expires_at ? <span className="block text-xs text-muted">Expires {fmtDate(s.expires_at, v.user.timezone)}</span> : null}</p>
                  {can && <ActionForm action={unshareScenarioAction} submit="Stop sharing" variant="secondary">{hidden}</ActionForm>}
                </>
              ) : can ? (
                <ActionForm action={shareScenarioAction} submit="Share by link" variant="secondary" keep>{hidden}<Field label="Expires after (days, optional)" htmlFor="days"><Input id="days" name="days" inputMode="numeric" placeholder="never" /></Field>{!v.user.email_verified_at && <p className="text-xs text-muted">Needs a verified email.</p>}</ActionForm>
              ) : null}
              {can && <ActionForm action={forkScenarioAction} submit="Fork a copy" variant="secondary">{hidden}</ActionForm>}
              {s.forked_from && <p className="text-xs text-muted">Forked from <span className="num">{s.forked_from}</span>.</p>}
            </div>
          </Panel>
          <Panel title="Saved runs">
            {runs.length === 0 ? <p className="text-sm text-muted">None yet.</p> : (
              <Table caption="Runs of this scenario"><thead><tr><Th>Strategy</Th><Th right>Seed</Th><Th right>P&amp;L</Th></tr></thead>
                <tbody>{runs.map((r) => <tr key={r.id}><Td><Link href={`${base}/runs/${r.id}`} className="hover:underline">{r.strategy_name}</Link></Td><Td right mono>{r.seed}</Td><Td right mono className={plusMinusTone(r.summary.pnl.total)}>{usd(r.summary.pnl.total, true)}</Td></tr>)}</tbody></Table>
            )}
          </Panel>
          {can && <Panel title="Delete"><ActionForm action={deleteScenarioAction} submit="Delete scenario" variant="danger">{hidden}<p className="text-sm text-muted">Refused while saved runs use it.</p></ActionForm></Panel>}
        </div>
      </div>
    </>
  )
}
