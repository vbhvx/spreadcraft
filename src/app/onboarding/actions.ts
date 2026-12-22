'use server'
import { asViewer, str } from '@/app/_lib'
import { finishOnboarding, saveOnboardingConfig, saveOnboardingPreferences, saveOnboardingProfile } from '@/server/dashboard'
import { homePath } from '@/server/session'
import type { FormState } from '@/components/ui/form'

export async function profileStepAction(_p: FormState, fd: FormData): Promise<FormState> {
  return asViewer(async (v) => {
    await saveOnboardingProfile(v.user, { name: str(fd, 'name'), org: str(fd, 'org'), role: str(fd, 'role') })
    return { redirect: '/onboarding/2' }
  }, { allowUnfinishedOnboarding: true })
}

export async function preferencesStepAction(_p: FormState, fd: FormData): Promise<FormState> {
  return asViewer(async (v) => {
    await saveOnboardingPreferences(v.user, { theme: str(fd, 'theme') || 'system', risk: str(fd, 'risk') || 'balanced', runFinished: fd.get('n_run_finished') === 'on', forked: fd.get('n_forked') === 'on', product: fd.get('n_product') === 'on' })
    return { redirect: '/onboarding/3' }
  }, { allowUnfinishedOnboarding: true })
}

export async function configStepAction(_p: FormState, fd: FormData): Promise<FormState> {
  return asViewer(async (v) => {
    await saveOnboardingConfig(v.user, { name: str(fd, 'workspace'), bankroll: Number(str(fd, 'bankroll')), seed: Number(str(fd, 'seed')) })
    return { redirect: '/onboarding/4' }
  }, { allowUnfinishedOnboarding: true })
}

export async function finishAction(_p: FormState, _fd: FormData): Promise<FormState> {
  return asViewer(async (v) => {
    await finishOnboarding(v.user)
    return { redirect: await homePath(v.user.id) }
  }, { allowUnfinishedOnboarding: true })
}
