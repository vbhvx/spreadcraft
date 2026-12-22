'use client'
import { useMemo, useState } from 'react'
import type { Article } from '@/lib/help'

export function HelpSearch({ articles }: { articles: Article[] }) {
  const [q, setQ] = useState('')
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
    return t.length ? articles.filter((a) => t.every((w) => `${a.title} ${a.body} ${a.tags.join(' ')}`.toLowerCase().includes(w))) : articles
  }, [q, articles])
  return (
    <div>
      <label className="block text-sm font-medium" htmlFor="help-q">Search help</label>
      <input id="help-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="slippage, dispute, api key" className="mt-1.5 h-10 w-full max-w-md rounded-md border border-line-strong bg-surface px-3 text-sm" />
      <p className="mt-2 text-xs text-muted" role="status">{shown.length} article{shown.length === 1 ? '' : 's'}</p>
      <div className="mt-3 divide-y divide-line rounded-lg border border-line bg-surface">
        {shown.map((a) => (
          <details key={a.id} className="group p-4">
            <summary className="cursor-pointer text-sm font-medium">{a.title}</summary>
            <p className="mt-2 max-w-prose text-sm leading-relaxed text-ink-2">{a.body}</p>
          </details>
        ))}
        {shown.length === 0 && <p className="p-4 text-sm text-muted">Nothing matches. Ask support below.</p>}
      </div>
    </div>
  )
}
