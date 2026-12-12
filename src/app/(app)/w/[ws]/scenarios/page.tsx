import Link from 'next/link'
import { Badge, Empty, PageHead, Panel, Table, Td, Th, fmtDate } from '@/components/ui/bits'
import { LinkButton } from '@/components/ui/button'
import { ActionForm, Field, Input, Textarea } from '@/components/ui/form'
import { requireWorkspace } from '@/server/session'
import { listScenarios } from '@/server/sims'
import { SCENARIO_PRESETS } from '@/engine'
import { WS_RANK } from '@/lib/plans'
import { newScenarioAction } from '../actions'

export const metadata = { title: 'Scenarios' }
export const dynamic = 'force-dynamic'

export default async function Scenarios({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ new?: string }> }) {
  const { viewer: v, ws } = await requireWorkspace((await params).ws)
  const sp = await searchParams
  const rows = await listScenarios(ws)
  const base = `/w/${ws.slug}`
  const can = WS_RANK[ws.role] >= WS_RANK.member
  return (
    <>
      <PageHead title="Scenarios" sub="A scenario is the market: event type, horizon, the hidden true-probability model, the trader population, fees and a default seed." action={can ? <LinkButton href={`${base}/scenarios?new=1`}>New scenario</LinkButton> : undefined} />
      {sp.new && can && (
        <Panel title="New scenario" className="mb-6">
          <ActionForm action={newScenarioAction} submit="Create scenario" className="max-w-xl">
            <input type="hidden" name="ws" value={ws.slug} />
            <Field label="Name" htmlFor="sn"><Input id="sn" name="name" required maxLength={80} defaultValue="My scenario" /></Field>
            <Field label="Default seed" htmlFor="ss" hint="Shown on the simulator with a copy button."><Input id="ss" name="seed" inputMode="numeric" defaultValue={String(ws.default_seed)} /></Field>
            <Field label="Parameters (JSON)" htmlFor="sp" hint="Start from a preset and edit. Missing fields take their defaults; invalid ones are refused with the field named."><Textarea id="sp" name="params" rows={10} className="num text-xs" defaultValue={JSON.stringify({ ...SCENARIO_PRESETS.baseline, title: 'My scenario', bankroll: ws.default_bankroll }, null, 2)} /></Field>
          </ActionForm>
        </Panel>
      )}
      {rows.length === 0 ? <Empty title="No scenarios">Create one, or fork one from the library.</Empty> : (
        <div className="rounded-lg border border-line bg-surface">
          <Table caption="Scenarios in this workspace">
            <thead><tr><Th>Name</Th><Th>Event</Th><Th>Horizon</Th><Th right>Seed</Th><Th right>Runs</Th><Th>Visibility</Th><Th>Updated</Th></tr></thead>
            <tbody>{rows.map((s) => (
              <tr key={s.id}>
                <Td><Link href={`${base}/scenarios/${s.id}`} className="font-medium hover:underline">{s.name}</Link>{s.is_sample && <span className="ml-2"><Badge>sample</Badge></span>}</Td>
                <Td>{s.params.eventType}</Td><Td mono>{s.params.horizonSec} s</Td><Td right mono>{s.seed}</Td><Td right mono>{s.runs}</Td>
                <Td><Badge tone={s.visibility === 'private' ? 'neutral' : 'info'}>{s.visibility === 'link' ? 'shared by link' : s.visibility}</Badge></Td>
                <Td className="whitespace-nowrap text-muted">{fmtDate(s.updated_at, v.user.timezone)}</Td>
              </tr>
            ))}</tbody>
          </Table>
        </div>
      )}
    </>
  )
}
