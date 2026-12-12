import { ActionForm, Check, Field, Input, Select } from '@/components/ui/form'
import { Panel } from '@/components/ui/bits'
import { listOauthAccounts } from '@/server/identity'
import { requireViewer } from '@/server/session'
import { deactivateAction, deleteAccountAction, saveProfileAction } from '../actions'

export const metadata = { title: 'Account settings' }

const ZONES = ['UTC', 'Europe/London', 'Europe/Berlin', 'America/New_York', 'America/Chicago', 'America/Los_Angeles', 'Asia/Kolkata', 'Asia/Singapore', 'Asia/Tokyo', 'Australia/Sydney']

export default async function ProfileSettings() {
  const { user: u } = await requireViewer()
  const zones = ZONES.includes(u.timezone) ? ZONES : [u.timezone, ...ZONES]
  const linked = await listOauthAccounts(u.id)
  return (
    <div className="max-w-2xl space-y-6">
      <Panel title="Personal and public profile">
        <ActionForm action={saveProfileAction} submit="Save changes" keep>
          <Field label="Name" htmlFor="name"><Input id="name" name="name" defaultValue={u.name} maxLength={100} /></Field>
          <Field label="Email" htmlFor="email-ro" hint={u.email_verified_at ? 'Verified.' : 'Not verified yet. Use the banner at the top to resend the link.'}><Input id="email-ro" value={u.email} readOnly disabled /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Organisation" htmlFor="org"><Input id="org" name="org" defaultValue={u.org_name} maxLength={100} /></Field>
            <Field label="Role" htmlFor="role"><Select id="role" name="role" defaultValue={u.role_title}><option value="">Not set</option><option value="student">Student</option><option value="educator">Educator</option><option value="developer">Developer</option><option value="researcher">Researcher</option></Select></Field>
          </div>
          <Field label="Default risk profile" htmlFor="risk" hint="Used when a new strategy needs a starting point."><Select id="risk" name="risk" defaultValue={u.default_risk}><option value="cautious">Cautious</option><option value="balanced">Balanced</option><option value="aggressive">Aggressive</option></Select></Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Language" htmlFor="locale" hint="The interface is English in this build."><Select id="locale" name="locale" defaultValue={u.locale}><option value="en">English</option><option value="de">Deutsch</option><option value="fr">Fran&ccedil;ais</option><option value="es">Espa&ntilde;ol</option><option value="hi">Hindi</option></Select></Field>
            <Field label="Time zone" htmlFor="timezone"><Select id="timezone" name="timezone" defaultValue={u.timezone}>{zones.map((z) => <option key={z}>{z}</option>)}</Select></Field>
            <Field label="Theme" htmlFor="theme"><Select id="theme" name="theme" defaultValue={u.theme}><option value="system">Match my system</option><option value="light">Light</option><option value="dark">Dark</option></Select></Field>
          </div>
          <fieldset className="space-y-2"><legend className="mb-1 text-sm font-medium">Notifications</legend>
            <Check name="n_run_finished" label="A batch or sweep finishes" defaultChecked={u.notif_prefs.run_finished !== false} />
            <Check name="n_forked" label="Someone forks a scenario I shared" defaultChecked={u.notif_prefs.forked !== false} />
            <Check name="n_product" label="Product news" defaultChecked={!!u.notif_prefs.product} />
            <p className="text-xs text-muted">Security notices are always delivered.</p>
          </fieldset>
        </ActionForm>
      </Panel>
      <Panel title="Connected accounts">
        {linked.length === 0 ? <p className="text-sm text-muted">No Google or GitHub account is linked. Signing in with a provider links by verified email, using the simulated provider screen on the login page.</p> : <ul className="space-y-1 text-sm">{linked.map((l) => <li key={l.provider} className="capitalize">{l.provider}, linked</li>)}</ul>}
        <p className="mt-3 text-xs text-muted">Workspace members and roles: open a workspace and choose <span className="underline">Members</span> from the menu, or use the workspace switcher.</p>
      </Panel>
      <Panel title="Deactivate account">
        <p className="mb-4 text-sm text-ink-2">Signs you out everywhere and stops your API keys. Your data is kept, and logging in again offers to reactivate.</p>
        <ActionForm action={deactivateAction} submit="Deactivate" variant="danger">
          <Field label="Password" htmlFor="deact-pw"><Input id="deact-pw" name="password" type="password" autoComplete="current-password" required /></Field>
        </ActionForm>
      </Panel>
      <Panel title="Delete account">
        <p className="mb-4 text-sm text-ink-2">Permanent and immediate. Your account, workspaces, scenarios, strategies, runs and API keys are removed and cannot be recovered.</p>
        <ActionForm action={deleteAccountAction} submit="Delete my account" variant="danger">
          <Field label="Password" htmlFor="del-pw"><Input id="del-pw" name="password" type="password" autoComplete="current-password" required /></Field>
          <Field label='Type "delete" to confirm' htmlFor="del-confirm"><Input id="del-confirm" name="confirm" autoComplete="off" required /></Field>
        </ActionForm>
      </Panel>
    </div>
  )
}
