import { one, query } from './db'

/** run_finished and forked are the two choices on the notification settings; product is an optional extra, security always arrives. */
export type NotifKind = 'run_finished' | 'forked' | 'product' | 'security'

const ALWAYS: NotifKind[] = ['security']

/** Creates an in-app notification unless the person switched that category off. `dedupe` makes a repeat call a no-op. */
export async function notify(userId: string, kind: NotifKind, title: string, body = '', href?: string, dedupe?: string, workspaceId?: string): Promise<boolean> {
  const u = await one<{ notif_prefs: Record<string, boolean>; is_system: boolean; status: string }>('SELECT notif_prefs, is_system, status FROM users WHERE id = $1', [userId])
  if (!u || u.is_system || u.status !== 'active') return false
  if (!ALWAYS.includes(kind) && u.notif_prefs[kind] === false) return false
  const r = await query('INSERT INTO notifications(user_id, workspace_id, kind, title, body, href, dedupe) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING RETURNING id', [userId, workspaceId ?? null, kind, title, body, href ?? null, dedupe ?? null])
  return r.length > 0
}

/** Notifications for the active workspace plus those that belong to no workspace (security). */
export const unreadCount = async (userId: string, workspaceId?: string): Promise<number> =>
  Number((await one<{ n: number }>('SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND read_at IS NULL AND ($2::uuid IS NULL OR workspace_id IS NULL OR workspace_id = $2)', [userId, workspaceId ?? null]))?.n ?? 0)

export const listNotifications = (userId: string, workspaceId?: string, limit = 100) =>
  query<{ id: string; kind: string; title: string; body: string; href: string | null; read_at: Date | null; created_at: Date }>(
    'SELECT id, kind, title, body, href, read_at, created_at FROM notifications WHERE user_id = $1 AND ($2::uuid IS NULL OR workspace_id IS NULL OR workspace_id = $2) ORDER BY created_at DESC LIMIT $3',
    [userId, workspaceId ?? null, limit],
  )

export const markAllRead = (userId: string, workspaceId?: string) =>
  query('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL AND ($2::uuid IS NULL OR workspace_id IS NULL OR workspace_id = $2)', [userId, workspaceId ?? null])
export const markRead = (userId: string, id: string) => query('UPDATE notifications SET read_at = now() WHERE user_id = $1 AND id = $2', [userId, id])
