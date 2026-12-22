import Link from 'next/link'
import { env } from '@/server/env'

/**
 * Google and GitHub sign-in. This build has no real OAuth clients, so the buttons lead to a simulated provider screen (only while the dev mailbox is on)
 * and say so; with it off they are disabled and explain why. Linking is by verified email only.
 */
export function OAuthButtons({ label }: { label: string }) {
  const on = env().DEV_MAILBOX === '1'
  const cls = 'inline-flex h-10 flex-1 items-center justify-center rounded-md border border-line-strong bg-surface px-3 text-sm font-medium hover:bg-surface-2'
  return (
    <div className="mt-6" role="group" aria-label="Sign in with a provider">
      <p className="mb-2 text-center text-xs text-muted">or</p>
      <div className="flex gap-2">
        {(['google', 'github'] as const).map((p) => on
          ? <Link key={p} href={`/dev/oauth/${p}`} className={cls}>{label} {p === 'google' ? 'Google' : 'GitHub'}</Link>
          : <span key={p} aria-disabled="true" className={`${cls} cursor-not-allowed opacity-50`}>{label} {p === 'google' ? 'Google' : 'GitHub'}</span>)}
      </div>
      <p className="mt-2 text-xs text-muted">{on ? 'Opens a simulated provider screen: this build never contacts Google or GitHub. Provider accounts count as verified.' : 'Not configured in this deployment.'}</p>
    </div>
  )
}
