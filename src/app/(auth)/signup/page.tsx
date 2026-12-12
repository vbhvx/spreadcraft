import Link from 'next/link'
import { ActionForm, Field, Input } from '@/components/ui/form'
import { OAuthButtons } from '@/components/app/oauth-buttons'
import { PLANS, isPlanId, money } from '@/lib/plans'
import { redirectIfSignedIn } from '@/server/session'
import { signUpAction } from '../actions'

export const metadata = { title: 'Sign up' }

export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  await redirectIfSignedIn()
  const { plan } = await searchParams
  const chosen = isPlanId(plan) ? PLANS[plan] : null
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Create your account</h1>
      <p className="mt-1 text-sm text-muted">Free to start, no card needed. Everything is simulated.</p>
      {chosen && (
        <p className="mt-4 rounded-md border border-line bg-surface-2 px-3 py-2 text-sm" role="note">
          You chose the <b>{chosen.name}</b> plan{chosen.priceCents > 0 ? ` (${money(chosen.priceCents)} a month, simulated)` : ''}. You start on Free and switch in Billing once you are in.
        </p>
      )}
      <ActionForm action={signUpAction} submit="Create account" pendingLabel="Creating" className="mt-6" keep>
        <input type="hidden" name="plan" value={chosen?.id ?? ''} />
        <Field label="Name (optional)" htmlFor="name"><Input id="name" name="name" autoComplete="name" maxLength={100} /></Field>
        <Field label="Email" htmlFor="email"><Input id="email" name="email" type="email" autoComplete="email" required /></Field>
        <Field label="Password" htmlFor="password" hint="At least 8 characters. Common and breached passwords are refused."><Input id="password" name="password" type="password" autoComplete="new-password" required minLength={8} /></Field>
      </ActionForm>
      <OAuthButtons label="Sign up with" />
      <p className="mt-6 text-sm text-muted">Already have an account? <Link href="/login" className="text-accent underline">Log in</Link>.</p>
    </>
  )
}
