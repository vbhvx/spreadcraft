import Link from 'next/link'
import { cn } from '@/lib/cn'

export interface CheckItem { id: string; label: string; hint: string; done: boolean; href: string }

export function Checklist({ items }: { items: CheckItem[] }) {
  const done = items.filter((i) => i.done).length
  return (
    <div>
      <p className="mb-3 text-sm text-muted"><span className="num text-ink">{done}</span> of {items.length} done</p>
      <ol className="space-y-2">
        {items.map((i) => (
          <li key={i.id} className="flex items-start gap-3">
            <span className={cn('mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full border text-xs', i.done ? 'border-ok bg-ok text-bg' : 'border-line-strong text-transparent')} aria-hidden>{i.done ? '✓' : '.'}</span>
            <div className="min-w-0">
              <p className={cn('text-sm', i.done && 'text-muted line-through')}>
                {i.done ? i.label : <Link href={i.href} className="font-medium hover:underline">{i.label}</Link>}
                <span className="sr-only">{i.done ? ', done' : ', not done'}</span>
              </p>
              {!i.done && <p className="text-xs text-muted">{i.hint}</p>}
            </div>
          </li>
        ))}
      </ol>
    </div>
  )
}
