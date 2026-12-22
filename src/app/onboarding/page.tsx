import { redirect } from 'next/navigation'
import { requireViewer } from '@/server/session'

export const dynamic = 'force-dynamic'

export default async function OnboardingIndex() {
  const v = await requireViewer({ allowUnfinishedOnboarding: true })
  redirect(v.user.onboarding_done ? '/dashboard' : `/onboarding/${Math.min(Math.max(v.user.onboarding_step, 1), 4)}`)
}
