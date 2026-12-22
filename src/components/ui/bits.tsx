import { cn } from '@/lib/cn'

export function Panel({ title, action, children, className, id }: { title?: string; action?: React.ReactNode; children: React.ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={cn('rounded-lg border border-line bg-surface', className)}>
      {(title || action) && (
        <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          {title && <h2 className="text-sm font-semibold tracking-tight">{title}</h2>}
          {action}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  )
}

export function Badge({ tone = 'neutral', children }: { tone?: 'neutral' | 'ok' | 'err' | 'warn' | 'accent' | 'info'; children: React.ReactNode }) {
  const t = { neutral: 'bg-surface-2 text-ink-2', ok: 'bg-ok-soft text-ok', err: 'bg-err-soft text-err', info: 'bg-info-soft text-info', warn: 'bg-warn-soft text-warn', accent: 'bg-accent-soft text-ink' }[tone]
  return <span className={cn('inline-flex items-center rounded px-1.5 py-0.5 text-xs font-medium', t)}>{children}</span>
}

export function Meter({ label, used, limit, unit = '' }: { label: string; used: number; limit: number; unit?: string }) {
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0
  const tone = pct >= 100 ? 'bg-err' : pct >= 80 ? 'bg-warn' : 'bg-accent'
  return (
    <div>
      <div className="flex items-baseline justify-between text-sm">
        <span className="text-ink-2">{label}</span>
        <span className="num text-ink">{used.toLocaleString('en-US')} / {limit.toLocaleString('en-US')}{unit}</span>
      </div>
      <div className="mt-1.5 h-1.5 rounded-full bg-surface-2" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={limit} aria-valuenow={used}>
        <div className={cn('h-full rounded-full', tone)} style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

export function Table({ children, caption }: { children: React.ReactNode; caption?: string }) {
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={caption ?? 'Table'}>
      <table className="w-full text-sm">
        {caption && <caption className="sr-only">{caption}</caption>}
        {children}
      </table>
    </div>
  )
}
export const Th = ({ children, right, className }: { children?: React.ReactNode; right?: boolean; className?: string }) => (
  <th scope="col" className={cn('px-3 py-2 text-xs font-medium text-muted', right ? 'text-right' : 'text-left', className)}>{children}</th>
)
export const Td = ({ children, right, mono, className }: { children?: React.ReactNode; right?: boolean; mono?: boolean; className?: string }) => (
  <td className={cn('px-3 py-2 border-t border-line align-middle', right && 'text-right', mono && 'num', className)}>{children}</td>
)

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-line-strong px-6 py-10 text-center">
      <p className="font-medium">{title}</p>
      {children && <div className="mt-1 text-sm text-muted">{children}</div>}
    </div>
  )
}

export function PageHead({ title, sub, action }: { title: string; sub?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {sub && <p className="mt-1 text-sm text-muted max-w-prose">{sub}</p>}
      </div>
      {action}
    </div>
  )
}

export function fmtDate(d: Date | string, tz = 'UTC'): string {
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: tz }).format(new Date(d))
}
