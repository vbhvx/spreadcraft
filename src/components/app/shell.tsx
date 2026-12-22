import Link from 'next/link'
import { CommandPalette } from '@/components/app/palette'
import { Wordmark } from '@/components/marketing/chrome'
import { ActionForm } from '@/components/ui/form'
import { unreadCount } from '@/server/notifications'
import type { UserRow } from '@/server/identity'
import type { WorkspaceRow } from '@/server/workspaces'
import { logoutAction, resendVerificationAction } from '@/app/shared-actions'

export const NAV: Array<[string, string]> = [
  ['dashboard', 'Dashboard'], ['simulator', 'Simulator'], ['scenarios', 'Scenarios'], ['strategies', 'Strategies'], ['runs', 'Runs'], ['compare', 'Compare'],
  ['library', 'Library'], ['analytics', 'Analytics'], ['activity', 'Activity'], ['notifications', 'Notifications'], ['inbox', 'Inbox'], ['profile', 'Profile'],
]

/** The signed-in chrome: a sidebar on wide screens, a menu on phones, the workspace switcher, notifications and the account menu. */
export async function AppShell({ user, ws, workspaces, path, children }: { user: UserRow; ws: WorkspaceRow; workspaces: WorkspaceRow[]; path: string; children: React.ReactNode }) {
  const unread = await unreadCount(user.id, ws.id)
  const base = `/w/${ws.slug}`
  const active = (h: string) => path === h || path.startsWith(`${h}/`)
  const items = [
    ...NAV.map(([k, l]) => ({ label: l, href: `${base}/${k}`, hint: 'Page' })),
    { label: 'Workspace members and roles', href: `${base}/members`, hint: 'Page' },
    { label: 'Account settings', href: '/settings/profile', hint: 'Settings' }, { label: 'Billing and subscription', href: '/settings/billing', hint: 'Settings' },
    { label: 'Security, sessions and API keys', href: '/settings/security', hint: 'Settings' }, { label: 'Help and support', href: '/help', hint: 'Page' },
    { label: 'Documentation', href: '/docs', hint: 'Page' },
  ]
  const link = (k: string, l: string) => {
    const h = `${base}/${k}`
    const on = active(h)
    return (
      <Link key={k} href={h} aria-current={on ? 'page' : undefined} className={`flex items-center justify-between rounded-md px-3 py-2 text-sm hover:bg-surface-2 ${on ? 'bg-surface-2 font-semibold text-ink' : 'text-ink-2'}`}>
        <span>{l}</span>
        {k === 'notifications' && unread > 0 && <span className="num rounded-full bg-accent px-1.5 text-xs text-accent-ink" aria-label={`${unread} unread`}>{unread}</span>}
      </Link>
    )
  }
  const switcher = (
    <details className="group relative">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-md border border-line-strong bg-surface px-3 py-2 text-sm hover:bg-surface-2 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0"><span className="block text-[11px] uppercase tracking-wide text-muted">Workspace</span><span className="block truncate font-medium">{ws.name}</span></span>
        <span aria-hidden className="text-xs text-muted">▾</span>
      </summary>
      <div className="absolute left-0 right-0 z-40 mt-1 rounded-md border border-line-strong bg-surface p-1.5 text-sm shadow-lg">
        {workspaces.map((w) => <Link key={w.id} href={`/w/${w.slug}/dashboard`} className="flex items-center justify-between gap-2 rounded px-2.5 py-1.5 hover:bg-surface-2"><span className="truncate">{w.name}</span><span className="text-xs text-muted">{w.role}</span></Link>)}
        <Link href={`${base}/members`} className="mt-1 block rounded border-t border-line px-2.5 py-1.5 text-ink-2 hover:bg-surface-2">Members and workspaces</Link>
      </div>
    </details>
  )
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[232px_minmax(0,1fr)]">
      <aside className="hidden border-r border-line bg-surface lg:block" aria-label="Sidebar">
        <div className="sticky top-0 flex max-h-dvh flex-col gap-4 overflow-y-auto p-4">
          <Wordmark href={`${base}/dashboard`} />
          {switcher}
          <nav aria-label="Workspace" className="flex flex-col gap-0.5">{NAV.map(([k, l]) => link(k, l))}</nav>
          <nav aria-label="Account" className="mt-auto flex flex-col gap-0.5 border-t border-line pt-3 text-sm text-ink-2">
            <Link href="/settings/profile" className="rounded-md px-3 py-1.5 hover:bg-surface-2">Account settings</Link>
            <Link href="/settings/billing" className="rounded-md px-3 py-1.5 hover:bg-surface-2">Billing</Link>
            <Link href="/settings/security" className="rounded-md px-3 py-1.5 hover:bg-surface-2">Security</Link>
            <Link href="/help" className="rounded-md px-3 py-1.5 hover:bg-surface-2">Help and support</Link>
          </nav>
        </div>
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-30 border-b border-line bg-bg/95 backdrop-blur">
          <div className="flex min-w-0 items-center gap-2 px-4 py-2.5 md:px-6">
            <div className="lg:hidden"><Wordmark href={`${base}/dashboard`} /></div>
            <p className="hidden truncate text-sm text-muted lg:block"><span className="text-ink">{ws.name}</span> · your role: {ws.role}</p>
            <div className="ml-auto flex items-center gap-2">
              <CommandPalette items={items} />
              <Link href={`${base}/notifications`} className="hidden h-9 items-center rounded-md border border-line-strong bg-surface px-3 text-sm hover:bg-surface-2 sm:inline-flex lg:hidden" aria-label={`Notifications, ${unread} unread`}>Alerts{unread > 0 && <span className="num ml-2 rounded-full bg-accent px-1.5 text-xs text-accent-ink">{unread}</span>}</Link>
              <details className="relative lg:hidden">
                <summary className="flex h-9 cursor-pointer list-none items-center rounded-md border border-line-strong bg-surface px-3 text-sm hover:bg-surface-2 [&::-webkit-details-marker]:hidden" aria-label="Open navigation menu">Menu</summary>
                <div className="absolute right-0 z-40 mt-1 max-h-[80dvh] w-64 overflow-y-auto rounded-md border border-line-strong bg-surface p-2 text-sm shadow-lg">
                  <div className="mb-2">{switcher}</div>
                  <nav aria-label="Workspace pages" className="flex flex-col">{NAV.map(([k, l]) => link(k, l))}</nav>
                  <div className="mt-2 border-t border-line pt-2">
                    <Link href="/settings/profile" className="block rounded px-3 py-2 hover:bg-surface-2">Account settings</Link>
                    <Link href="/settings/billing" className="block rounded px-3 py-2 hover:bg-surface-2">Billing</Link>
                    <Link href="/settings/security" className="block rounded px-3 py-2 hover:bg-surface-2">Security</Link>
                    <Link href="/help" className="block rounded px-3 py-2 hover:bg-surface-2">Help and support</Link>
                  </div>
                </div>
              </details>
              <details className="relative">
                <summary className="flex h-9 cursor-pointer list-none items-center rounded-md border border-line-strong bg-surface px-3 text-sm hover:bg-surface-2 [&::-webkit-details-marker]:hidden"><span className="hidden max-w-28 truncate sm:inline">{user.name || user.handle}</span><span className="sm:hidden">Account</span></summary>
                <div className="absolute right-0 z-40 mt-1 w-60 rounded-md border border-line-strong bg-surface p-1.5 text-sm shadow-lg">
                  <p className="truncate px-2.5 py-1.5 text-xs text-muted">{user.email}</p>
                  <Link href={`${base}/profile`} className="block rounded px-2.5 py-1.5 hover:bg-surface-2">Your profile</Link>
                  <Link href="/settings/profile" className="block rounded px-2.5 py-1.5 hover:bg-surface-2">Account settings</Link>
                  <Link href="/settings/billing" className="block rounded px-2.5 py-1.5 hover:bg-surface-2">Billing and subscription</Link>
                  <Link href="/settings/security" className="block rounded px-2.5 py-1.5 hover:bg-surface-2">Security</Link>
                  <Link href="/help" className="block rounded px-2.5 py-1.5 hover:bg-surface-2">Help and support</Link>
                  <form action={logoutAction}><button className="mt-1 block w-full rounded px-2.5 py-1.5 text-left text-err hover:bg-surface-2">Log out</button></form>
                </div>
              </details>
            </div>
          </div>
        </header>
        {!user.email_verified_at && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line bg-warn-soft px-4 py-2 text-sm text-warn md:px-6" role="region" aria-label="Email verification">
            <span>Verify your email to create API keys and share scenarios publicly. Everything else works without it.</span>
            <ActionForm action={resendVerificationAction} submit="Resend the link" variant="ghost" className="flex items-center gap-3 space-y-0 [&_button]:h-8" />
            <Link href="/dev/mail" className="underline">Open dev mailbox</Link>
          </div>
        )}
        <main id="main" className="px-4 py-6 md:px-6 md:py-8">{children}</main>
        <p className="border-t border-line px-4 py-3 text-center text-xs text-muted md:px-6">Simulation; not advice. Synthetic markets, synthetic traders, simulated money.</p>
      </div>
    </div>
  )
}
