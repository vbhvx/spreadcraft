import Link from 'next/link'
import { PageHead } from '@/components/ui/bits'

const TABS = [['/settings/profile', 'Account'], ['/settings/subscription', 'Subscription'], ['/settings/billing', 'Cards and invoices'], ['/settings/security', 'Security and API keys']]

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PageHead title="Settings" />
      <nav aria-label="Settings sections" className="mb-6 flex gap-1 overflow-x-auto border-b border-line">
        {TABS.map(([h, l]) => <Link key={h} href={h!} className="whitespace-nowrap border-b-2 border-transparent px-3 py-2 text-sm text-ink-2 hover:text-ink">{l}</Link>)}
      </nav>
      {children}
    </>
  )
}
