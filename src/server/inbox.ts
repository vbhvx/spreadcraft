import { z } from 'zod'
import { one, query, tx } from './db'
import { AppError } from './errors'

export interface Thread { id: string; kind: 'support'; subject: string; status: 'open' | 'closed'; created_at: Date; updated_at: Date }
export interface Message { id: string; author: 'user' | 'support'; body: string; created_at: Date }

const text = z.string().trim().min(1, 'Write a message.').max(4000)
const subject = z.string().trim().min(3, 'Give the thread a subject (3 to 140 characters).').max(140)

export async function createThread(userId: string, subj: string, body: string, workspaceId?: string): Promise<string> {
  const s = subject.safeParse(subj)
  const b = text.safeParse(body)
  if (!s.success) throw new AppError('BAD_REQUEST', s.error.issues[0]!.message)
  if (!b.success) throw new AppError('BAD_REQUEST', b.error.issues[0]!.message)
  const open = (await one<{ n: number }>(`SELECT count(*)::int AS n FROM threads WHERE user_id = $1 AND status = 'open' AND kind = 'support'`, [userId]))!.n
  if (open >= 20) throw new AppError('CONFLICT', 'You have 20 open support threads. Close some first.')
  return tx(async (t) => {
    const th = (await t.one<{ id: string }>(`INSERT INTO threads(user_id, workspace_id, kind, subject) VALUES ($1,$3,'support',$2) RETURNING id`, [userId, s.data, workspaceId ?? null]))!
    await t.rows(`INSERT INTO messages(thread_id, author, body, created_at) VALUES ($1,'user',$2, clock_timestamp())`, [th.id, b.data])
    // Simulated support: an acknowledgement, clearly labelled. No person reads these in this build.
    await t.rows(`INSERT INTO messages(thread_id, author, body, created_at) VALUES ($1,'support',$2, clock_timestamp() + interval '1 millisecond')`, [th.id, 'Thanks. This is a simulated support desk, so no person will answer, but your message is saved here. You can reply, close the thread and reopen it.'])
    return th.id
  })
}

export const listThreads = (userId: string, workspaceId?: string) =>
  query<Thread>('SELECT id, kind, subject, status, created_at, updated_at FROM threads WHERE user_id = $1 AND ($2::uuid IS NULL OR workspace_id IS NULL OR workspace_id = $2) ORDER BY updated_at DESC', [userId, workspaceId ?? null])

export async function getThread(userId: string, id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return undefined
  const t = await one<Thread>('SELECT id, kind, subject, status, created_at, updated_at FROM threads WHERE id = $1 AND user_id = $2', [id, userId])
  if (!t) return undefined
  return { thread: t, messages: await query<Message>('SELECT id, author, body, created_at FROM messages WHERE thread_id = $1 ORDER BY created_at, id', [id]) }
}

export async function reply(userId: string, id: string, body: string): Promise<void> {
  const b = text.safeParse(body)
  if (!b.success) throw new AppError('BAD_REQUEST', b.error.issues[0]!.message)
  const t = await getThread(userId, id)
  if (!t) throw new AppError('NOT_FOUND', 'Thread not found.')
  if (t.thread.status === 'closed') throw new AppError('CONFLICT', 'This thread is closed. Reopen it to reply.')
  await query(`INSERT INTO messages(thread_id, author, body) VALUES ($1,'user',$2)`, [id, b.data])
  await query('UPDATE threads SET updated_at = now() WHERE id = $1', [id])
}

export async function setStatus(userId: string, id: string, status: 'open' | 'closed'): Promise<void> {
  const r = await query('UPDATE threads SET status = $3, updated_at = now() WHERE id = $1 AND user_id = $2 RETURNING id', [id, userId, status])
  if (!r.length) throw new AppError('NOT_FOUND', 'Thread not found.')
}
