import { ActionForm, Check, Field, Input, Select } from '@/components/ui/form'
import { Badge, Panel, Table, Td, Th, fmtDate } from '@/components/ui/bits'
import { listSessions, recoveryCodesLeft } from '@/server/identity'
import { listApiKeys, MAX_ACTIVE_KEYS } from '@/server/apikeys'
import { listWorkspaces } from '@/server/workspaces'
import { getSubscription } from '@/server/billing'
import { requireViewer } from '@/server/session'
import { PLANS } from '@/lib/plans'
import { beginTotpAction, changePasswordAction, confirmTotpAction, createKeyAction, disableTotpAction, emailOtpAction, regenCodesAction, revokeAllKeysAction, revokeKeyAction, revokeOthersAction, revokeSessionAction } from '../actions'

export const metadata = { title: 'Security' }
export const dynamic = 'force-dynamic'

export default async function Security() {
  const v = await requireViewer()
  const u = v.user
  const [sessions, left, keys, sub] = await Promise.all([listSessions(u.id), u.totp_enabled ? recoveryCodesLeft(u.id) : Promise.resolve(0), listApiKeys(u.id), getSubscription(u.id)])
  const wss = await listWorkspaces(u.id)
  const active = keys.filter((k) => !k.revoked_at && (!k.expires_at || k.expires_at > new Date()))
  return (
    <div className="max-w-4xl space-y-6">
      <Panel title="Two-factor authentication" action={<Badge tone={u.totp_enabled ? 'ok' : 'neutral'}>{u.totp_enabled ? 'on' : 'off'}</Badge>}>
        {u.totp_enabled ? (
          <div className="space-y-5">
            <p className="text-sm text-ink-2">An authenticator code is asked for after your password. {left} of 10 recovery codes are unused.</p>
            <ActionForm action={regenCodesAction} submit="Make new recovery codes" variant="secondary" keep>
              <Field label="Password" htmlFor="rc-pw"><Input id="rc-pw" name="password" type="password" autoComplete="current-password" required /></Field>
            </ActionForm>
            <ActionForm action={disableTotpAction} submit="Turn two-factor off" variant="danger" keep>
              <Field label="Password" htmlFor="off-pw"><Input id="off-pw" name="password" type="password" autoComplete="current-password" required /></Field>
            </ActionForm>
          </div>
        ) : (
          <div className="space-y-5">
            <p className="text-sm text-ink-2">Use any time-based authenticator app (RFC 6238). Step 1 makes a key; step 2 proves your app has it and gives you 10 single-use recovery codes. Two-factor is optional (moderators and operators must have it on in production).</p>
            <ActionForm action={beginTotpAction} submit="1. Make a key" variant="secondary" keep />
            <ActionForm action={confirmTotpAction} submit="2. Turn on two-factor" keep>
              <Field label="Code from your app" htmlFor="totp-code"><Input id="totp-code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required className="num max-w-40" /></Field>
            </ActionForm>
          </div>
        )}
      </Panel>

      <Panel title="Emailed sign-in code" action={<Badge tone={u.email_otp_enabled ? 'ok' : 'neutral'}>{u.email_otp_enabled ? 'on' : 'off'}</Badge>}>
        <p className="mb-3 text-sm text-ink-2">A 6-digit code sent to your email is accepted as the second step, expires in 10 minutes and allows 5 attempts. Needs a verified email.</p>
        <ActionForm action={emailOtpAction} submit={u.email_otp_enabled ? 'Turn off' : 'Turn on'} variant="secondary" keep>
          <input type="hidden" name="enable" value={u.email_otp_enabled ? '0' : '1'} />
          <Field label="Password" htmlFor="eo-pw"><Input id="eo-pw" name="password" type="password" autoComplete="current-password" required /></Field>
        </ActionForm>
      </Panel>

      <Panel title="Change password">
        <ActionForm action={changePasswordAction} submit="Change password">
          <Field label="Current password" htmlFor="cp-cur"><Input id="cp-cur" name="current" type="password" autoComplete="current-password" required /></Field>
          <Field label="New password" htmlFor="cp-new" hint="At least 8 characters. Common and breached passwords are refused."><Input id="cp-new" name="next" type="password" autoComplete="new-password" required minLength={8} /></Field>
          <Field label="Repeat the new password" htmlFor="cp-conf"><Input id="cp-conf" name="confirm" type="password" autoComplete="new-password" required minLength={8} /></Field>
        </ActionForm>
      </Panel>

      <Panel title="Sessions" action={sessions.length > 1 ? <form action={revokeOthersAction}><button className="text-sm text-err hover:underline">Sign out all other sessions</button></form> : undefined} className="[&>div]:p-0">
        <Table caption="Active sessions">
          <thead><tr><Th>Device</Th><Th>Address</Th><Th>Last active</Th><Th><span className="sr-only">Actions</span></Th></tr></thead>
          <tbody>
            {sessions.map((s) => (
              <tr key={s.id}>
                <Td className="max-w-64 truncate">{(s.user_agent || 'Unknown').slice(0, 60)}{s.id === v.sessionId && <span className="ml-2"><Badge tone="accent">this session</Badge></span>}</Td>
                <Td mono className="text-muted">{s.ip || '-'}</Td>
                <Td className="text-muted">{fmtDate(s.last_seen_at, u.timezone)}</Td>
                <Td right>{s.id !== v.sessionId && <form action={revokeSessionAction}><input type="hidden" name="id" value={s.id} /><button className="text-sm text-err hover:underline">Revoke</button></form>}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Panel>

      <Panel title="Create an API key">
        <p className="mb-4 text-sm text-ink-2">Keys drive Spreadcraft from code: <code className="num">Authorization: Bearer spk_live_...</code>. A key works in one workspace only. Scopes: read (list and fetch), run (runs, batches, sweeps) and write (scenarios and strategies). Creating one needs a verified email and your password. At most {MAX_ACTIVE_KEYS} are active at once ({active.length} now). Your {PLANS[sub.plan].name} plan allows {PLANS[sub.plan].dailyRequests.toLocaleString('en-US')} key requests a day. Sharing, members and account settings are not reachable by keys.</p>
        {!u.email_verified_at && <p className="mb-3 rounded border border-line bg-warn-soft p-2.5 text-sm text-warn">Verify your email before creating a key.</p>}
        <ActionForm action={createKeyAction} submit="Create key" keep>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Key name" htmlFor="k-name"><Input id="k-name" name="name" required maxLength={60} placeholder="notebook" /></Field>
            <Field label="Workspace" htmlFor="k-ws"><Select id="k-ws" name="ws" defaultValue={wss[0]?.slug}>{wss.map((w) => <option key={w.id} value={w.slug}>{w.name}</option>)}</Select></Field>
            <Field label="Expires in (days)" htmlFor="k-exp" hint="Optional, 1 to 365."><Input id="k-exp" name="expires" type="number" min={1} max={365} /></Field>
          </div>
          <fieldset className="space-y-2"><legend className="mb-1 text-sm font-medium">Scopes</legend>
            <Check name="scope_read" label="read: list and fetch scenarios, strategies, runs" defaultChecked />
            <Check name="scope_run" label="run: create runs, batches and sweeps" />
            <Check name="scope_write" label="write: create and change scenarios and strategies" />
          </fieldset>
          <Field label="Your password" htmlFor="k-pw" hint="Step-up confirmation."><Input id="k-pw" name="password" type="password" autoComplete="current-password" required className="max-w-xs" /></Field>
        </ActionForm>
      </Panel>
      <Panel title="API keys" className="[&>div]:p-0" action={active.length > 0 ? (
        <details className="relative"><summary className="cursor-pointer text-sm text-err">Revoke all</summary>
          <div className="absolute right-0 z-10 mt-1 w-72 rounded border border-line-strong bg-surface p-3 shadow-lg"><ActionForm action={revokeAllKeysAction} submit="Revoke every key" variant="danger" keep><p className="text-sm text-ink-2">Every key stops working at once.</p><Field label="Your password" htmlFor="ra-pw"><Input id="ra-pw" name="password" type="password" autoComplete="current-password" required /></Field></ActionForm></div>
        </details>) : undefined}>
        <Table caption="API keys">
          <thead><tr><Th>Name</Th><Th>Prefix</Th><Th>Scopes</Th><Th>Last used</Th><Th><span className="sr-only">Actions</span></Th></tr></thead>
          <tbody>
            {keys.length === 0 && <tr><Td className="text-muted">No keys yet.</Td><Td /><Td /><Td /><Td /></tr>}
            {keys.map((k) => (
              <tr key={k.id} className={k.revoked_at ? 'opacity-60' : ''}>
                <Td>{k.name}{k.revoked_at && <span className="ml-2"><Badge tone="err">revoked</Badge></span>}{k.expires_at && !k.revoked_at && <span className="ml-2 text-xs text-muted">expires {fmtDate(k.expires_at, u.timezone)}</span>}</Td>
                <Td mono>spk_live_{k.prefix}_...</Td>
                <Td className="text-xs">{k.scopes.join(', ')}</Td>
                <Td className="text-muted">{k.last_used_at ? fmtDate(k.last_used_at, u.timezone) : 'never'}</Td>
                <Td right>{!k.revoked_at && (
                  <details className="relative inline-block text-left"><summary className="cursor-pointer text-sm text-err">Revoke</summary>
                    <div className="absolute right-0 z-10 mt-1 w-64 rounded border border-line-strong bg-surface p-3 shadow-lg">
                      <ActionForm action={revokeKeyAction} submit="Revoke key" variant="danger" keep><input type="hidden" name="id" value={k.id} /><Field label="Confirm with your password" htmlFor={`rk-${k.id}`}><Input id={`rk-${k.id}`} name="password" type="password" autoComplete="current-password" required /></Field></ActionForm>
                    </div>
                  </details>
                )}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Panel>
    </div>
  )
}
