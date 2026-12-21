import Link from 'next/link'
import { DOCS } from '@/lib/docs'

export default function DocsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto grid max-w-[1180px] grid-cols-[minmax(0,1fr)] gap-8 px-4 pb-16 pt-10 sm:px-5 md:grid-cols-[210px_minmax(0,1fr)] md:pt-12">
      <nav aria-label="Documentation" className="min-w-0 md:sticky md:top-6 md:self-start">
        <p className="mb-2 text-xs text-muted">Documentation</p>
        <ul className="flex gap-1 overflow-x-auto md:block md:space-y-0.5">
          {DOCS.map((d) => <li key={d.slug}><Link href={`/docs/${d.slug}`} className="block whitespace-nowrap rounded-md px-3 py-2 text-sm text-ink-2 hover:bg-surface-2 hover:text-ink">{d.title}</Link></li>)}
        </ul>
      </nav>
      <div className="min-w-0">{children}</div>
    </div>
  )
}
