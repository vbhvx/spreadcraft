import 'server-only'
import { redirect } from 'next/navigation'
import { AppError } from '@/server/errors'
import { requireViewer, requestContext } from '@/server/session'
import type { Viewer } from '@/server/session'
import { assertCan, userPrincipal } from '@/server/principal'
import type { Principal } from '@/server/principal'
import type { Action } from '@/lib/plans'
import type { FormState } from '@/components/ui/form'

export const str = (fd: FormData, k: string): string => String(fd.get(k) ?? '')

function toState(e: unknown): FormState {
  if (e instanceof AppError) return { error: e.message }
  console.error(JSON.stringify({ level: 'error', msg: (e as Error)?.message }))
  return { error: 'Something went wrong on our side. Try again.' }
}

export function isRedirect(e: unknown): boolean {
  return typeof e === 'object' && e !== null && 'digest' in e && String((e as { digest: unknown }).digest).startsWith('NEXT_REDIRECT')
}

/**
 * Run a server action as the signed-in person. Like an API route it names the permission it needs (default: any signed-in member), so a moderator-only
 * action cannot be reached by forging a form post. AppErrors become form messages; `redirect` is honoured outside the try block.
 */
export async function asViewer(fn: (v: Viewer, p: Principal, ctx: { ip: string; ua: string }) => Promise<FormState | void>, opts: { allowUnfinishedOnboarding?: boolean; perm?: Action } = {}): Promise<FormState> {
  let out: FormState | void
  try {
    const v = await requireViewer({ allowUnfinishedOnboarding: opts.allowUnfinishedOnboarding })
    const p = userPrincipal(v.user, v.sessionId)
    assertCan(p, opts.perm ?? 'member')
    out = await fn(v, p, await requestContext())
  } catch (e) {
    if (isRedirect(e)) throw e
    return toState(e)
  }
  if (out && out.redirect && !out.error) redirect(out.redirect)
  return out ?? { ok: 'Saved.' }
}

export async function asGuest(fn: (ctx: { ip: string; ua: string }) => Promise<FormState | void>): Promise<FormState> {
  let out: FormState | void
  try {
    out = await fn(await requestContext())
  } catch (e) {
    if (isRedirect(e)) throw e
    return toState(e)
  }
  if (out && out.redirect && !out.error) redirect(out.redirect)
  return out ?? { ok: 'Done.' }
}
