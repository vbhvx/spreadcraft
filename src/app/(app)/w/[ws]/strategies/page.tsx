import Link from 'next/link'
import { Badge, Empty, PageHead, Panel, Table, Td, Th, fmtDate } from '@/components/ui/bits'
import { LinkButton } from '@/components/ui/button'
import { ActionForm, Field, Input, Textarea } from '@/components/ui/form'
import { requireWorkspace } from '@/server/session'
import { listStrategies } from '@/server/sims'
import { STRATEGY_PRESETS } from '@/engine'
import { WS_RANK } from '@/lib/plans'
import { newStrategyAction } from '../actions'

export const metadata = { title: 'Strategies' }
export const dynamic = 'force-dynamic'

export default async function Strategies({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ new?: string }> }) {
  const { viewer: v, ws } = await requireWorkspace((await params).ws)
  const sp = await searchParams
  const rows = await listStrategies(ws)
  const base = `/w/${ws.slug}`
  const can = WS_RANK[ws.role] >= WS_RANK.member
  return (
    <>
      <PageHead title="Strategies" sub="A strategy is how the maker quotes: model, spread, risk aversion, sizes, limits and kill switches. Every change is a new immutable version." action={can ? <LinkButton href={`${base}/strategies?new=1`}>New strategy</LinkButton> : undefined} />
      {sp.new && can && (
        <Panel title="New strategy" className="mb-6">
          <ActionForm action={newStrategyAction} submit="Create strategy" className="max-w-xl">
            <input type="hidden" name="ws" value={ws.slug} />
            <Field label="Name" htmlFor="stn"><Input id="stn" name="name" required maxLength={80} defaultValue="My strategy" /></Field>
            <Field label="Note for version 1 (optional)" htmlFor="stnote"><Input id="stnote" name="note" maxLength={200} /></Field>
            <Field label="Parameters (JSON)" htmlFor="stp" hint="Kinds: inventory_skew, fixed_spread, ladder, idle. Missing fields take their defaults."><Textarea id="stp" name="params" rows={14} className="num text-xs" defaultValue={JSON.stringify(STRATEGY_PRESETS.wide, null, 2)} /></Field>
          </ActionForm>
        </Panel>
      )}
      {rows.length === 0 ? <Empty title="No strategies">Create one, or fork one from the library.</Empty> : (
        <div className="rounded-lg border border-line bg-surface">
          <Table caption="Strategies in this workspace">
            <thead><tr><Th>Name</Th><Th>Model</Th><Th right>Spread</Th><Th right>Risk aversion</Th><Th right>Version</Th><Th right>Runs</Th><Th>Created</Th></tr></thead>
            <tbody>{rows.map((s) => (
              <tr key={s.id}>
                <Td><Link href={`${base}/strategies/${s.id}`} className="font-medium hover:underline">{s.name}</Link>{s.is_sample && <span className="ml-2"><Badge>sample</Badge></span>}</Td>
                <Td>{s.params.kind.replace('_', ' ')}</Td><Td right mono>{s.params.baseSpreadTicks}</Td><Td right mono>{s.params.riskAversion}</Td><Td right mono>v{s.current_version}</Td><Td right mono>{s.runs}</Td>
                <Td className="whitespace-nowrap text-muted">{fmtDate(s.created_at, v.user.timezone)}</Td>
              </tr>
            ))}</tbody>
          </Table>
        </div>
      )}
    </>
  )
}
