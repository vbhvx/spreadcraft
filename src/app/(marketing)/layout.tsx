import { redirect } from 'next/navigation'
import { EndCta, SiteFooter, SiteHeader } from '@/components/marketing/chrome'
import { getSession } from '@/server/session'

export const dynamic = 'force-dynamic'

/** Public pages for everyone, except a signed-in person who has not finished onboarding: every page sends them back to it. */
export default async function MarketingLayout({ children }: { children: React.ReactNode }) {
  const s = await getSession().catch(() => null)
  if (s && !s.mfaPending && !s.user.onboarding_done) redirect(`/onboarding/${Math.min(Math.max(s.user.onboarding_step, 1), 4)}`)
  return (
    <>
      <SiteHeader />
      <main id="main">{children}</main>
      <EndCta />
      <SiteFooter />
    </>
  )
}
