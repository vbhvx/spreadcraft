import { Badge, PageHead, Panel, Table, Td, Th, fmtDate } from '@/components/ui/bits'
import { Button } from '@/components/ui/button'
import { ActionForm, Field, Input, Select } from '@/components/ui/form'
import { requireWorkspace } from '@/server/session'
import { listMembers, listWorkspaces } from '@/server/workspaces'
import { WS_RANK } from '@/lib/plans'
import { addMemberAction, deleteWorkspaceAction, newTeamAction, removeMemberAction, roleAction, updateWorkspaceAction } from '../actions'

export const metadata = { title: 'Workspace members' }
export const dynamic = 'force-dynamic'

export default async function Members({ params }: { params: Promise<{ ws: string }> }) {
  const { viewer: v, ws } = await requireWorkspace((await params).ws)
  const [members, all] = await Promise.all([listMembers(ws.id), listWorkspaces(v.user.id)])
  const admin = WS_RANK[ws.role] >= WS_RANK.admin
  const owner = ws.role === 'owner'
  return (
    <>
      <PageHead title="Workspace and members" sub="Everything in Spreadcraft belongs to one workspace. Roles: a viewer reads and runs, a member also saves, an admin also manages people, the owner also changes roles and deletes." />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6">
          <Panel title={`People (${members.length})`}>
            <Table caption="Workspace members and their roles">
              <thead><tr><Th>Person</Th><Th>Role</Th><Th>Joined</Th>{admin && <Th>Manage</Th>}</tr></thead>
              <tbody>{members.map((m) => (
                <tr key={m.user_id}>
                  <Td>{m.name || m.handle}<span className="block text-xs text-muted">{m.email}</span></Td>
                  <Td>{m.role === 'owner' || !owner ? <Badge tone={m.role === 'owner' ? 'accent' : 'neutral'}>{m.role}</Badge> : (
                    <form action={roleAction} className="flex items-center gap-1"><input type="hidden" name="ws" value={ws.slug} /><input type="hidden" name="user" value={m.user_id} />
                      <label className="sr-only" htmlFor={`r-${m.user_id}`}>Role for {m.name || m.handle}</label>
                      <select id={`r-${m.user_id}`} name="role" defaultValue={m.role} className="h-9 rounded-md border border-line-strong bg-surface px-2 text-sm"><option>viewer</option><option>member</option><option>admin</option></select>
                      <Button type="submit" variant="secondary" className="h-9 px-3">Set</Button></form>
                  )}</Td>
                  <Td className="whitespace-nowrap text-muted">{fmtDate(m.created_at, v.user.timezone)}</Td>
                  {admin && <Td>{m.role !== 'owner' && (m.role !== 'admin' || owner) ? <form action={removeMemberAction}><input type="hidden" name="ws" value={ws.slug} /><input type="hidden" name="user" value={m.user_id} /><Button type="submit" variant="ghost" className="h-9 px-3 text-err">Remove</Button></form> : null}</Td>}
                </tr>
              ))}</tbody>
            </Table>
            {!admin && <form action={removeMemberAction} className="mt-3"><input type="hidden" name="ws" value={ws.slug} /><input type="hidden" name="user" value={v.user.id} /><Button type="submit" variant="secondary">Leave this workspace</Button></form>}
          </Panel>
          {admin && (
            <Panel title="Add a person">
              <ActionForm action={addMemberAction} submit="Add person" className="max-w-md">
                <input type="hidden" name="ws" value={ws.slug} />
                <Field label="Their email" htmlFor="am-email" hint="They need an account already."><Input id="am-email" name="email" type="email" required /></Field>
                <Field label="Role" htmlFor="am-role"><Select id="am-role" name="role" defaultValue="member"><option value="viewer">viewer</option><option value="member">member</option><option value="admin">admin</option></Select></Field>
              </ActionForm>
            </Panel>
          )}
        </div>
        <div className="min-w-0 space-y-6">
          {admin && (
            <Panel title="Workspace settings">
              <ActionForm action={updateWorkspaceAction} submit="Save settings" keep>
                <input type="hidden" name="ws" value={ws.slug} />
                <Field label="Name" htmlFor="ws-name"><Input id="ws-name" name="name" defaultValue={ws.name} required maxLength={80} /></Field>
                <Field label="Starting bankroll ($)" htmlFor="ws-bank" hint="Simulated cash for new runs."><Input id="ws-bank" name="bankroll" inputMode="numeric" defaultValue={String(ws.default_bankroll)} /></Field>
                <Field label="Default seed" htmlFor="ws-seed"><Input id="ws-seed" name="seed" inputMode="numeric" defaultValue={String(ws.default_seed)} /></Field>
              </ActionForm>
            </Panel>
          )}
          <Panel title="Your workspaces">
            <ul className="space-y-1 text-sm">{all.map((w) => <li key={w.id} className="flex items-center justify-between gap-2"><a href={`/w/${w.slug}/dashboard`} className="inline-flex min-h-9 items-center hover:underline">{w.name}</a><span className="text-xs text-muted">{w.kind}, {w.role}</span></li>)}</ul>
            <ActionForm action={newTeamAction} submit="Create team workspace" variant="secondary" className="mt-4"><Field label="New team workspace" htmlFor="tw"><Input id="tw" name="name" required minLength={2} maxLength={80} placeholder="Study group" /></Field></ActionForm>
          </Panel>
          {owner && ws.kind === 'team' && (
            <Panel title="Delete this workspace"><ActionForm action={deleteWorkspaceAction} submit="Delete workspace" variant="danger"><input type="hidden" name="ws" value={ws.slug} /><Field label="Your password" htmlFor="dw"><Input id="dw" name="password" type="password" required autoComplete="current-password" /></Field><p className="text-xs text-muted">Removes its scenarios, strategies, runs and keys. This cannot be undone.</p></ActionForm></Panel>
          )}
        </div>
      </div>
    </>
  )
}
