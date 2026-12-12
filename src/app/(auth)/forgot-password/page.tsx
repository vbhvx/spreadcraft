import Link from 'next/link'
import { ActionForm, Field, Input } from '@/components/ui/form'
import { forgotAction } from '../actions'

export const metadata = { title: 'Reset password' }

export default function ForgotPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Reset your password</h1>
      <p className="mt-1 text-sm text-muted">Enter your email. If it has an account, you get a link that works once for 30 minutes.</p>
      <ActionForm action={forgotAction} submit="Send reset link" className="mt-6" keep>
        <Field label="Email" htmlFor="email"><Input id="email" name="email" type="email" autoComplete="email" required /></Field>
      </ActionForm>
      <p className="mt-6 text-sm text-muted"><Link href="/dev/mail" className="text-accent underline">Open the dev mailbox</Link> to read the message (nothing is sent over the internet). <Link href="/login" className="ml-1 underline">Back to log in</Link></p>
    </>
  )
}
