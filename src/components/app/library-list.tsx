import Link from 'next/link'
import { Badge } from '@/components/ui/bits'
import { Button, LinkButton } from '@/components/ui/button'
import type { LibraryItem } from '@/server/library'

/** Shared by the public library and the workspace library. Filters are plain GET links, so they work without scripts. */
export function LibraryList({ items, sp, basePath, fork, tryBase, loginHref }: {
  items: LibraryItem[]; sp: { kind?: string; q?: string }; basePath: string
  fork?: { action: (fd: FormData) => Promise<void>; ws: string }; tryBase?: string; loginHref?: (id: string) => string
}) {
  const tab = (k: string, l: string) => <Link key={k} href={k ? `${basePath}?kind=${k}` : basePath} aria-current={(sp.kind ?? '') === k ? 'page' : undefined} className={`inline-flex h-9 items-center rounded-md px-3 text-sm ${(sp.kind ?? '') === k ? 'bg-accent text-accent-ink' : 'border border-line-strong text-ink-2 hover:bg-surface-2'}`}>{l}</Link>
  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-2">
        {tab('', 'All')}{tab('scenario', 'Scenarios')}{tab('strategy', 'Strategies')}
        <form className="ml-auto flex gap-2" role="search" action={basePath}>
          {sp.kind && <input type="hidden" name="kind" value={sp.kind} />}
          <label htmlFor="lq" className="sr-only">Search the library</label>
          <input id="lq" name="q" defaultValue={sp.q ?? ''} placeholder="toxic, ladder, election" className="h-9 w-48 rounded-md border border-line-strong bg-surface px-3 text-sm" />
          <Button variant="secondary" type="submit" className="h-9">Search</Button>
        </form>
      </div>
      {items.length === 0 ? <p className="rounded-lg border border-dashed border-line-strong p-8 text-center text-sm text-muted">Nothing matches that search.</p> : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((i) => (
            <li key={i.id} className="flex flex-col rounded-lg border border-line bg-surface p-4">
              <div className="flex items-center gap-2"><Badge tone={i.kind === 'scenario' ? 'info' : 'accent'}>{i.kind}</Badge>{i.event_type && <span className="text-xs text-muted">{i.event_type}</span>}</div>
              <h3 className="mt-2 text-base font-semibold tracking-tight">{i.title}</h3>
              <p className="mt-1 flex-1 text-sm text-ink-2">{i.blurb}</p>
              <p className="mt-2 flex flex-wrap gap-1">{i.tags.map((t) => <span key={t} className="rounded bg-surface-2 px-1.5 py-0.5 text-xs text-muted">{t}</span>)}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {i.kind === 'scenario' && <LinkButton href={tryBase ? `${tryBase}?lib=${i.id}` : `/explore/${i.id}`} variant="secondary" className="h-9">{tryBase ? 'Try it' : 'Run it'}</LinkButton>}
                {fork ? <form action={fork.action}><input type="hidden" name="ws" value={fork.ws} /><input type="hidden" name="id" value={i.id} /><Button type="submit" className="h-9">Fork into workspace</Button></form>
                  : loginHref ? <LinkButton href={loginHref(i.id)} className="h-9">Log in to fork</LinkButton> : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
