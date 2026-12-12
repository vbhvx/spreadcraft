import { LinkButton } from '@/components/ui/button'
import { verifyEmail } from '@/server/identity'
import { getSession, signedInHome } from '@/server/session'

export const metadata = { title: 'Verify email' }
export const dynamic = 'force-dynamic'

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams
  const ok = token ? await verifyEmail(token) : false
  const s = await getSession()
  const home = (await signedInHome()) ?? '/login'
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">{ok ? 'Email verified' : 'This link does not work'}</h1>
      <p className="mt-2 text-sm text-muted">{ok ? 'You can now propose markets, post comments and create API keys.' : 'It may have been used already or it expired. Log in and use the banner to send a new one.'}</p>
      <div className="mt-6"><LinkButton href={s ? home : '/login'}>{s ? 'Continue' : 'Log in'}</LinkButton></div>
    </>
  )
}
