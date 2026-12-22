import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Wordmark } from '@/components/marketing/chrome'
import { Checklist } from '@/components/app/checklist'
import { ActionForm, Check, Field, Input, Select } from '@/components/ui/form'
import { checklist } from '@/server/dashboard'
import { homePath, requireViewer } from '@/server/session'
import { homeWorkspace } from '@/server/workspaces'
import { configStepAction, finishAction, preferencesStepAction, profileStepAction } from '../actions'

export const metadata = { title: 'Set up your account' }
export const dynamic = 'force-dynamic'

const STEPS = ['Profile', 'Preferences', 'Configuration', 'Launch checklist']

export default async function Onboarding({ params }: { params: Promise<{ step: string }> }) {
  const { step: raw } = await params
  const v = await requireViewer({ allowUnfinishedOnboarding: true })
  if (v.user.onboarding_done) redirect(await homePath(v.user.id))
  const n = Number(raw)
  if (!Number.isInteger(n) || n < 1 || n > 4) redirect(`/onboarding/${Math.min(Math.max(v.user.onboarding_step, 1), 4)}`)
  // steps are taken in order: you cannot skip ahead of the one you reached
  if (n > v.user.onboarding_step) redirect(`/onboarding/${Math.min(Math.max(v.user.onboarding_step, 1), 4)}`)
  const u = v.user
  const ws = (await homeWorkspace(u.id))!
  return (
    <main id="main" className="mx-auto max-w-2xl px-4 py-8 sm:px-5">
      <Wordmark />
      <ol className="mt-8 flex gap-2 text-xs" aria-label="Setup steps">
        {STEPS.map((s, i) => (
          <li key={s} className="min-w-0 flex-1" aria-current={i + 1 === n ? 'step' : undefined}>
            <div className={`h-1 rounded-full ${i + 1 <= u.onboarding_step ? 'bg-accent' : 'bg-surface-2'}`} />
            <Link href={`/onboarding/${i + 1}`} className={`mt-1.5 block truncate ${i + 1 === n ? 'font-medium text-ink' : 'text-muted'} ${i + 1 > u.onboarding_step ? 'pointer-events-none' : ''}`}>{i + 1}. {s}</Link>
          </li>
        ))}
      </ol>

      {n === 1 && (
        <>
          <h1 className="mt-8 text-2xl font-semibold tracking-tight">Tell us who you are</h1>
          <p className="mt-1 text-sm text-muted">This only shapes the examples we show you.</p>
          <ActionForm action={profileStepAction} submit="Continue" className="mt-6" keep>
            <Field label="Name" htmlFor="name"><Input id="name" name="name" defaultValue={u.name} maxLength={100} /></Field>
            <Field label="Organisation (optional)" htmlFor="org"><Input id="org" name="org" defaultValue={u.org_name} maxLength={100} /></Field>
            <Field label="What best describes you?" htmlFor="role"><Select id="role" name="role" defaultValue={u.role_title || 'student'}><option value="student">Student</option><option value="educator">Educator</option><option value="developer">Developer</option><option value="researcher">Researcher</option></Select></Field>
          </ActionForm>
        </>
      )}

      {n === 2 && (
        <>
          <h1 className="mt-8 text-2xl font-semibold tracking-tight">Your preferences</h1>
          <p className="mt-1 text-sm text-muted">You can change all of this in Account settings.</p>
          <ActionForm action={preferencesStepAction} submit="Continue" className="mt-6" keep>
            <Field label="Theme" htmlFor="theme"><Select id="theme" name="theme" defaultValue={u.theme}><option value="system">Match my system</option><option value="light">Light</option><option value="dark">Dark</option></Select></Field>
            <Field label="Default risk profile" htmlFor="risk" hint="Cautious quotes wide and small, aggressive quotes tight and large."><Select id="risk" name="risk" defaultValue={u.default_risk}><option value="cautious">Cautious</option><option value="balanced">Balanced</option><option value="aggressive">Aggressive</option></Select></Field>
            <fieldset className="space-y-2"><legend className="mb-1 text-sm font-medium">Email me when</legend>
              <Check name="n_run_finished" label="A batch or sweep finishes" defaultChecked />
              <Check name="n_forked" label="Someone forks a scenario I shared" defaultChecked />
              <Check name="n_product" label="There is product news" />
            </fieldset>
          </ActionForm>
        </>
      )}

      {n === 3 && (
        <>
          <h1 className="mt-8 text-2xl font-semibold tracking-tight">Configure your workspace</h1>
          <p className="mt-1 text-sm text-muted">Everything you build lives in a workspace. Set its name, the simulated cash the market maker starts with, and the seed new scenarios begin from.</p>
          <ActionForm action={configStepAction} submit="Continue" className="mt-6" keep>
            <Field label="Workspace name" htmlFor="workspace"><Input id="workspace" name="workspace" defaultValue={ws.name} required minLength={2} maxLength={80} /></Field>
            <Field label="Starting bankroll ($, simulated)" htmlFor="bankroll" hint="Whole dollars from 10 to 1,000,000. Orders that do not fit this cash are rejected."><Input id="bankroll" name="bankroll" inputMode="numeric" defaultValue={String(ws.default_bankroll)} required /></Field>
            <Field label="Default seed" htmlFor="seed" hint="The same seed gives the same market every time. 42 is a fine start."><Input id="seed" name="seed" inputMode="numeric" defaultValue={String(ws.default_seed)} required /></Field>
          </ActionForm>
        </>
      )}

      {n === 4 && (
        <>
          <h1 className="mt-8 text-2xl font-semibold tracking-tight">Your launch checklist</h1>
          <p className="mt-1 text-sm text-muted">The fastest way to learn Spreadcraft is to do these seven things: run the baseline market maker and watch informed traders beat it, widen the spread, rerun with the same seed and compare. You can finish now and come back to them from the dashboard.</p>
          <div className="mt-6 rounded-lg border border-line bg-surface p-5"><Checklist items={(await checklist(u, ws)).map((c) => ({ id: c.key, label: c.title, hint: c.hint, done: c.done || (c.key === 'workspace'), href: c.href }))} /></div>
          <ActionForm action={finishAction} submit="Finish onboarding" className="mt-6" hideSubmit={false} keep />
          <p className="mt-3 text-xs text-muted">Everything here is simulated. <Link href="/dev/mail" className="underline">Dev mailbox</Link> has your verification link.</p>
        </>
      )}
    </main>
  )
}
