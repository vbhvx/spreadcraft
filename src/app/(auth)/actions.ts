'use server'
import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'
import { completeMfa, logIn, oauthSignIn, requestPasswordReset, resetPassword, resolveSession, sendEmailOtp, signUp } from '@/server/identity'
import { AppError } from '@/server/errors'
import { env } from '@/server/env'
import { SESSION_COOKIE, homePath, safeNext, setSessionCookie } from '@/server/session'
import { asGuest, str } from '@/app/_lib'
import type { FormState } from '@/components/ui/form'

/** After a password login the cookie is not set yet in this request, so ask the session what the home page is. */
async function homeAfter(token: string): Promise<string> {
  const s = await resolveSession(token)
  if (!s) return '/login'
  return s.user.onboarding_done ? homePath(s.user.id) : `/onboarding/${Math.min(Math.max(s.user.onboarding_step, 1), 4)}`
}

const THIRTY_DAYS = 30 * 86_400_000

export async function signUpAction(_p: FormState, fd: FormData): Promise<FormState> {
  return asGuest(async (ctx) => {
    const r = await signUp({ name: str(fd, 'name'), email: str(fd, 'email'), password: str(fd, 'password'), plan: str(fd, 'plan') || null }, ctx)
    await setSessionCookie(r.sessionToken, new Date(Date.now() + THIRTY_DAYS))
    return { redirect: '/onboarding/1' }
  })
}

export interface LoginState extends FormState { reactivate?: boolean }

export async function loginAction(_p: LoginState, fd: FormData): Promise<LoginState> {
  const out = await asGuest(async (ctx) => {
    const next = safeNext(str(fd, 'next'), '')
    const r = await logIn(str(fd, 'email'), str(fd, 'password'), ctx, { reactivate: fd.get('reactivate') === '1' })
    if (r.kind === 'reactivate') return { reactivate: true, error: 'This account is deactivated. You can reactivate it now.' } as LoginState
    if (r.kind === 'mfa') {
      await setSessionCookie(r.token, new Date(Date.now() + 15 * 60_000))
      return { redirect: `/verify-otp${next ? `?next=${encodeURIComponent(next)}` : ''}` }
    }
    await setSessionCookie(r.token, new Date(Date.now() + THIRTY_DAYS))
    // Back to the page they first tried to open; onboarding still comes first when it is unfinished.
    const home = await homeAfter(r.token)
    return { redirect: home.startsWith('/onboarding') ? home : next || home }
  })
  return out as LoginState
}

export async function otpAction(_p: FormState, fd: FormData): Promise<FormState> {
  return asGuest(async () => {
    const s = await resolveSession((await cookies()).get(SESSION_COOKIE)?.value)
    if (!s || !s.mfaPending) return { redirect: '/login' }
    const ok = await completeMfa(s.id, s.user, str(fd, 'code'))
    if (!ok) return { error: 'That code did not work. Try again, or use a recovery code.' }
    await setSessionCookie((await cookies()).get(SESSION_COOKIE)!.value, new Date(Date.now() + THIRTY_DAYS))
    const home = s.user.onboarding_done ? await homePath(s.user.id) : `/onboarding/${Math.min(Math.max(s.user.onboarding_step, 1), 4)}`
    return { redirect: home.startsWith('/onboarding') ? home : safeNext(str(fd, 'next'), '') || home }
  })
}

export async function emailOtpAction(_p: FormState, _fd: FormData): Promise<FormState> {
  return asGuest(async () => {
    const s = await resolveSession((await cookies()).get(SESSION_COOKIE)?.value)
    if (!s || !s.mfaPending) return { redirect: '/login' }
    if (!s.user.email_otp_enabled) throw new AppError('BAD_REQUEST', 'Emailed codes are not turned on for this account.')
    await sendEmailOtp(s.user)
    return { ok: 'Code sent. Open the dev mailbox to read it.' }
  })
}

export async function forgotAction(_p: FormState, fd: FormData): Promise<FormState> {
  return asGuest(async (ctx) => {
    await requestPasswordReset(str(fd, 'email'), ctx)
    return { ok: 'If that address has an account, a reset link is on its way. In this build it lands in the dev mailbox.' }
  })
}

export async function resetAction(_p: FormState, fd: FormData): Promise<FormState> {
  return asGuest(async (ctx) => {
    if (str(fd, 'password') !== str(fd, 'confirm')) return { error: 'The two passwords do not match.' }
    await resetPassword(str(fd, 'token'), str(fd, 'password'), ctx)
    return { redirect: '/login?reset=1' }
  })
}

export async function leaveOtpAction(): Promise<void> {
  const t = (await cookies()).get(SESSION_COOKIE)?.value
  if (t) (await cookies()).delete(SESSION_COOKIE)
  redirect('/login')
}

/** The simulated provider's consent screen posts here. It only exists while the dev mailbox is on, and it never contacts a real provider. */
export async function simulatedOAuthAction(_p: FormState, fd: FormData): Promise<FormState> {
  return asGuest(async (ctx) => {
    if (env().DEV_MAILBOX !== '1') throw new AppError('NOT_FOUND', 'Not found.')
    const provider = str(fd, 'provider')
    if (provider !== 'google' && provider !== 'github') throw new AppError('BAD_REQUEST', 'Unknown provider.')
    const email = str(fd, 'email').trim().toLowerCase()
    const r = await oauthSignIn(provider, `sim:${provider}:${email}`, email, str(fd, 'name'), ctx)
    const s = await resolveSession(r.token)
    await setSessionCookie(r.token, new Date(Date.now() + (s?.mfaPending ? 15 * 60_000 : THIRTY_DAYS)))
    if (s?.mfaPending) return { redirect: '/verify-otp' }
    return { redirect: await homeAfter(r.token) }
  })
}

