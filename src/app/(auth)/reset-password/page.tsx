import Link from 'next/link'
import { ActionForm, Field, Input } from '@/components/ui/form'
import { resetAction } from '../actions'

export const metadata = { title: 'Choose a new password' }

export default async function ResetPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams
  if (!token) return <><h1 className="text-2xl font-semibold tracking-tight">Reset link missing</h1><p className="mt-2 text-sm text-muted">Open the link from your email, or <Link href="/forgot-password" className="text-accent underline">ask for a new one</Link>.</p></>
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Choose a new password</h1>
      <p className="mt-1 text-sm text-muted">This signs you out everywhere. You will log in again afterwards.</p>
      <ActionForm action={resetAction} submit="Set password" className="mt-6" keep>
        <input type="hidden" name="token" value={token} />
        <Field label="New password" htmlFor="password" hint="At least 8 characters."><Input id="password" name="password" type="password" autoComplete="new-password" required minLength={8} /></Field>
        <Field label="Repeat it" htmlFor="confirm"><Input id="confirm" name="confirm" type="password" autoComplete="new-password" required minLength={8} /></Field>
      </ActionForm>
    </>
  )
}
