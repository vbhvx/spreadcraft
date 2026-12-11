import { env } from './env'
import { one, query } from './db'

/** Simulated mail: messages go to the dev_mail table, never to a network. */
export async function sendMail(to: string, subject: string, body: string, link?: string): Promise<void> {
  await query('INSERT INTO dev_mail(to_email, subject, body, link) VALUES ($1,$2,$3,$4)', [to, subject, body, link ?? null])
}

export const absUrl = (path: string): string => new URL(path, env().APP_URL).toString()

export async function latestMail(to: string) {
  return one<{ subject: string; body: string; link: string | null }>('SELECT subject, body, link FROM dev_mail WHERE to_email = $1 ORDER BY created_at DESC LIMIT 1', [to])
}
