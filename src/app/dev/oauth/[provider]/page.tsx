import { notFound } from 'next/navigation'
import { ActionForm, Field, Input } from '@/components/ui/form'
import { Wordmark } from '@/components/marketing/chrome'
import { env } from '@/server/env'
import { redirectIfSignedIn } from '@/server/session'
import { simulatedOAuthAction } from '@/app/(auth)/actions'

export const metadata = { title: 'Simulated sign-in' }
export const dynamic = 'force-dynamic'

/** A stand-in for a provider's consent screen. Open only while the dev mailbox is on. It asks for nothing real: type any address you like. */
export default async function SimulatedProvider({ params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params
  if (env().DEV_MAILBOX !== '1' || (provider !== 'google' && provider !== 'github')) notFound()
  await redirectIfSignedIn()
  const name = provider === 'google' ? 'Google' : 'GitHub'
  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-5">
      <Wordmark />
      <h1 className="mt-8 text-2xl font-semibold tracking-tight">Continue with {name}</h1>
      <p className="mt-2 rounded-md border border-line bg-warn-soft px-3 py-2 text-sm text-warn" role="note">This is a simulated {name} screen inside Spreadcraft. No request is made to {name}. Enter any email address: it is treated as verified, and an existing Agora account with that email is linked by it.</p>
      <ActionForm action={simulatedOAuthAction} submit={`Continue as this ${name} account`} className="mt-6" keep>
        <input type="hidden" name="provider" value={provider} />
        <Field label={`${name} email`} htmlFor="email"><Input id="email" name="email" type="email" required autoComplete="off" /></Field>
        <Field label="Display name" htmlFor="name"><Input id="name" name="name" autoComplete="off" /></Field>
      </ActionForm>
    </main>
  )
}
