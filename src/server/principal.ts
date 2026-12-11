import { AppError } from './errors'
import { env } from './env'
import type { UserRow } from './identity'
import { KEY_ALLOWS, roleCan } from '@/lib/plans'
import type { Action, KeyScope } from '@/lib/plans'

/** Who is acting: a signed-in member (browser session) or an API key (scopes) acting for the account that created it. Anonymous callers have no principal. */
export interface Principal {
  type: 'user' | 'api_key'
  /** The account the action is attributed to. */
  userId: string
  /** The key id for keys, the session id for browsers. */
  credentialId: string
  label: string
  user: UserRow
  scopes?: KeyScope[]
  /** Keys act inside the one workspace they were created for. */
  workspaceId?: string
}

export const userPrincipal = (user: UserRow, sessionId: string): Principal => ({ type: 'user', userId: user.id, credentialId: sessionId, label: user.handle, user })
export const keyPrincipal = (user: UserRow, keyId: string, name: string, scopes: KeyScope[], workspaceId: string): Principal => ({ type: 'api_key', userId: user.id, credentialId: keyId, label: `key:${name}`, user, scopes, workspaceId })

/** The single permission rule. Used by every API route (through route()) and by server actions. */
export function can(p: Principal | null, action: Action): boolean {
  if (action === 'public') return true
  if (!p) return false
  if (p.type === 'api_key') {
    const allowed = KEY_ALLOWS[action]
    return !!allowed && (p.scopes ?? []).some((s) => allowed.includes(s))
  }
  if (!roleCan(p.user.platform_role, action)) return false
  // Operators curate the public library, so in production they must have two-factor on.
  if (action === 'operate' && env().NODE_ENV === 'production' && !p.user.totp_enabled) return false
  return true
}

export function assertCan(p: Principal | null, action: Action, what = 'do that'): asserts p is Principal {
  if (action === 'public') return
  if (!p) throw new AppError('UNAUTHENTICATED', 'Log in, or send an API key as "Authorization: Bearer spk_live_...".')
  if (can(p, action)) return
  if (p.type === 'api_key') throw new AppError('FORBIDDEN', `This key's scopes do not allow that (${action} needs ${(KEY_ALLOWS[action] ?? ['a browser session']).join(' or ')}).`)
  if (action === 'operate' && roleCan(p.user.platform_role, action)) throw new AppError('FORBIDDEN', 'Operators must turn on two-factor in Security before using the console.')
  throw new AppError('FORBIDDEN', `Your account cannot ${what}.`)
}
