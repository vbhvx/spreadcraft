import { PageHead, Panel, Table, Td, Th, fmtDate } from '@/components/ui/bits'
import { LinkButton } from '@/components/ui/button'
import { ActionForm, Field, Input, Textarea } from '@/components/ui/form'
import { requireWorkspace } from '@/server/session'
import { getStrategy } from '@/server/sims'
import { WS_RANK } from '@/lib/plans'
import { deleteStrategyAction, newVersionAction } from '../../actions'

export const metadata = { title: 'Strategy' }
export const dynamic = 'force-dynamic'

export default async function StrategyPage({ params }: { params: Promise<{ ws: string; id: string }> }) {
  const p = await params
  const { viewer: v, ws } = await requireWorkspace(p.ws)
  const { strategy, versions } = await getStrategy(ws, p.id)
  const can = WS_RANK[ws.role] >= WS_RANK.member
  const hidden = <><input type="hidden" name="ws" value={ws.slug} /><input type="hidden" name="id" value={strategy.id} /></>
  return (
    <>
      <PageHead title={strategy.name} sub={`Strategy ${strategy.id}. Current version ${strategy.current_version}. Versions never change once saved.`} action={<LinkButton href={`/w/${ws.slug}/simulator?strategy=${strategy.id}`}>Open in simulator</LinkButton>} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Panel title="Save a new version">
          <ActionForm action={newVersionAction} submit={can ? 'Save as a new version' : undefined} hideSubmit={!can} keep>
            {hidden}
            <Field label="Name" htmlFor="sn"><Input id="sn" name="name" defaultValue={strategy.name} required maxLength={80} disabled={!can} /></Field>
            <Field label="What changed (optional)" htmlFor="note"><Input id="note" name="note" maxLength={200} disabled={!can} /></Field>
            <Field label="Parameters (JSON)" htmlFor="par" hint="Saving unchanged parameters keeps the current version."><Textarea id="par" name="params" rows={16} className="num text-xs" defaultValue={JSON.stringify(strategy.params, null, 2)} disabled={!can} /></Field>
          </ActionForm>
        </Panel>
        <div className="space-y-6">
          <Panel title="Versions">
            <Table caption="Versions of this strategy"><thead><tr><Th>Version</Th><Th right>Spread</Th><Th right>Risk</Th><Th>Saved</Th></tr></thead>
              <tbody>{versions.map((x) => <tr key={x.id}><Td mono>v{x.version}{x.note && <span className="block font-sans text-xs text-muted">{x.note}</span>}</Td><Td right mono>{x.params.baseSpreadTicks}</Td><Td right mono>{x.params.riskAversion}</Td><Td className="whitespace-nowrap text-muted">{fmtDate(x.created_at, v.user.timezone)}</Td></tr>)}</tbody></Table>
          </Panel>
          {can && <Panel title="Delete"><ActionForm action={deleteStrategyAction} submit="Delete strategy" variant="danger">{hidden}<p className="text-sm text-muted">Saved runs keep their own copy of the parameters.</p></ActionForm></Panel>}
        </div>
      </div>
    </>
  )
}
