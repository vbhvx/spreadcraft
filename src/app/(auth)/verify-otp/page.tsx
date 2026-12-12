import { redirect } from 'next/navigation'
import { signedInHome } from '@/server/session'
import { ActionForm, Field, Input } from '@/components/ui/form'
import { getSession, safeNext } from '@/server/session'
import { emailOtpAction, leaveOtpAction, otpAction } from '../actions'

export const metadata = { title: 'Two-factor code' }

export default async function OtpPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const s = await getSession()
  if (!s) redirect('/login')
  if (!s.mfaPending) redirect((await signedInHome()) ?? '/login')
  const { next } = await searchParams
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Two-factor code</h1>
      <p className="mt-1 text-sm text-muted">Enter the 6-digit code from your authenticator app{s.user.email_otp_enabled ? ', the code we emailed you,' : ''} or one of your recovery codes.</p>
      <ActionForm action={otpAction} submit="Continue" className="mt-6" keep>
        <input type="hidden" name="next" value={safeNext(next, '')} />
        <Field label="Code" htmlFor="code"><Input id="code" name="code" autoComplete="one-time-code" inputMode="text" required autoFocus className="num tracking-widest" /></Field>
      </ActionForm>
      {s.user.email_otp_enabled && <ActionForm action={emailOtpAction} submit="Email me a code" variant="secondary" className="mt-3" keep />}
      <form action={leaveOtpAction} className="mt-6"><button className="text-sm text-muted underline">Use a different account</button></form>
    </>
  )
}
