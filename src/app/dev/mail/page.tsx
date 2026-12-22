import Link from 'next/link'
import { notFound } from 'next/navigation'
import { query } from '@/server/db'
import { env } from '@/server/env'
import { getSession, signedInHome } from '@/server/session'
import { fmtDate } from '@/components/ui/bits'

export const metadata = { title: 'Dev mailbox' }
export const dynamic = 'force-dynamic'

/** The simulated outbox. Signed-in users see their own mail; signed-out visitors can look up an address, which is fine for a local simulation. */
export default async function DevMail({ searchParams }: { searchParams: Promise<{ to?: string }> }) {
  if (env().DEV_MAILBOX !== '1') notFound()
  const s = await getSession()
  const home = (await signedInHome()) ?? '/login'
  const { to } = await searchParams
  const addr = (to ?? s?.user.email ?? '').trim().toLowerCase()
  const mails = addr ? await query<{ id: string; subject: string; body: string; link: string | null; created_at: Date }>('SELECT id, subject, body, link, created_at FROM dev_mail WHERE to_email = $1 ORDER BY created_at DESC LIMIT 30', [addr]) : []
  return (
    <main id="main" className="mx-auto max-w-2xl px-5 py-10">
      <Link href={s ? home : '/login'} className="text-sm text-accent hover:underline">&larr; Back</Link>
      <h1 className="mt-4 text-2xl font-semibold tracking-tight">Dev mailbox</h1>
      <p className="mt-1 text-sm text-muted">Spreadcraft sends no real email. Every message lands here instead.</p>
      <form className="mt-5 flex gap-2" role="search"><label className="sr-only" htmlFor="to">Address</label><input id="to" name="to" type="email" defaultValue={addr} placeholder="you@example.com" className="h-10 flex-1 rounded-md border border-line-strong bg-surface px-3 text-sm" /><button className="h-10 rounded-md border border-line-strong bg-surface px-4 text-sm hover:bg-surface-2">Show</button></form>
      <ul className="mt-6 space-y-3">
        {mails.length === 0 && <li className="text-sm text-muted">{addr ? 'No messages for that address.' : 'Enter an address.'}</li>}
        {mails.map((m) => (
          <li key={m.id} className="rounded-lg border border-line bg-surface p-4">
            <p className="font-medium">{m.subject}</p>
            <p className="text-xs text-muted">{fmtDate(m.created_at)}</p>
            <pre className="mt-2 whitespace-pre-wrap text-sm text-ink-2">{m.body}</pre>
            {m.link && <p className="mt-2 text-sm"><a href={m.link} className="break-all text-accent underline">{m.link}</a></p>}
          </li>
        ))}
      </ul>
    </main>
  )
}
