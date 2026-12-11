import 'server-only'
import { cache } from 'react'
import { cookies, headers } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { env } from './env'
import { clientIp } from './clientip'
import { resolveSession } from './identity'
import { getWorkspace, homeWorkspace } from './workspaces'
import type { WorkspaceRow } from './workspaces'
import type { SessionInfo, UserRow } from './identity'

export { SESSION_COOKIE } from './session-names'
import { SESSION_COOKIE } from './session-names'

export const cookieOpts = (expires?: Date) => ({
  httpOnly: true, sameSite: 'lax' as const, path: '/', secure: env().NODE_ENV === 'production', ...(expires ? { expires } : {}),
})

export async function setSessionCookie(token: string, expires: Date): Promise<void> {
  ;(await cookies()).set(SESSION_COOKIE, token, cookieOpts(expires))
}
export async function clearSessionCookie(): Promise<void> {
  const c = await cookies()
  c.delete(SESSION_COOKIE)
}

export const getSession = cache(async (): Promise<SessionInfo | null> => resolveSession((await cookies()).get(SESSION_COOKIE)?.value))

export async function requestContext(): Promise<{ ip: string; ua: string }> {
  const h = await headers()
  return { ip: clientIp(h.get('x-forwarded-for'), env().TRUSTED_PROXY_HOPS), ua: h.get('user-agent') ?? '' }
}

export async function currentPath(): Promise<string> {
  return (await headers()).get('x-pathname') ?? '/'
}

/** Only same-origin relative paths survive: stops open redirects through ?next=. */
export function safeNext(next: string | null | undefined, fallback = '/'): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.includes('\\') || /[\r\n]/.test(next)) return fallback
  return next
}

export interface Viewer {
  user: UserRow
  sessionId: string
}

/** Where "the dashboard" is for a signed-in person: the dashboard of their first (personal) workspace. */
export async function homePath(userId: string): Promise<string> {
  const w = await homeWorkspace(userId)
  return w ? `/w/${w.slug}/dashboard` : '/onboarding/1'
}

const onboardingPath = (step: number) => `/onboarding/${Math.min(Math.max(step, 1), 4)}`

/**
 * Gate for signed-in pages: login (returning to the page they asked for), pending 2FA, then onboarding, in that order.
 */
export async function requireViewer(opts: { allowUnfinishedOnboarding?: boolean } = {}): Promise<Viewer> {
  const s = await getSession()
  if (!s) redirect(`/login?next=${encodeURIComponent(await currentPath())}`)
  if (s.mfaPending) redirect('/verify-otp')
  if (!s.user.onboarding_done && !opts.allowUnfinishedOnboarding) redirect(onboardingPath(s.user.onboarding_step))
  return { user: s.user, sessionId: s.id }
}

/** Where a signed-in person starts: the dashboard, or onboarding while it is unfinished. Null when nobody is signed in. */
export async function signedInHome(): Promise<string | null> {
  const s = await getSession()
  if (!s || s.mfaPending) return null
  return s.user.onboarding_done ? homePath(s.user.id) : onboardingPath(s.user.onboarding_step)
}

export async function redirectIfSignedIn(): Promise<void> {
  const home = await signedInHome()
  if (home) redirect(home)
}

/** The workspace named in the URL, for a signed-in, onboarded member. A workspace you are not in is a 404, same as one that does not exist. */
export async function requireWorkspace(slug: string): Promise<{ viewer: Viewer; ws: WorkspaceRow }> {
  const viewer = await requireViewer()
  const ws = await getWorkspace(slug, viewer.user.id)
  if (!ws) notFound()
  return { viewer, ws }
}
