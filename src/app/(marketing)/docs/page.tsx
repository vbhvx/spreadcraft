import Link from 'next/link'
import { DOCS } from '@/lib/docs'

export const metadata = { title: 'Documentation' }

export default function DocsIndex() {
  return (
    <>
      <h1 className="text-4xl font-semibold tracking-tight">Documentation</h1>
      <p className="mt-3 max-w-xl text-lg text-ink-2">Quick start, the quote model, order book rules, risk controls, determinism and seeds, and the API.</p>
      <ul className="mt-8 grid gap-4 sm:grid-cols-2">
        {DOCS.map((d) => (
          <li key={d.slug} className="rounded-lg border border-line bg-surface p-5">
            <Link href={`/docs/${d.slug}`} className="font-medium hover:underline">{d.title}</Link>
            <p className="mt-1 text-sm text-ink-2">{d.summary}</p>
          </li>
        ))}
      </ul>
    </>
  )
}
