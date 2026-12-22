import { redirect } from 'next/navigation'
import { signedInHome } from '@/server/session'

export const dynamic = 'force-dynamic'

/** Unknown address: signed-in people land on the dashboard (or onboarding), everyone else on the login page. */
export default async function CatchAll() {
  redirect((await signedInHome()) ?? '/login')
}
