'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'

export interface PaletteItem { label: string; href: string; hint?: string }

export function CommandPalette({ items }: { items: PaletteItem[] }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [i, setI] = useState(0)
  const ref = useRef<HTMLDialogElement>(null)
  const router = useRouter()
  const shown = useMemo(() => items.filter((x) => `${x.label} ${x.hint ?? ''}`.toLowerCase().includes(q.toLowerCase())).slice(0, 9), [items, q])

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen((o) => !o) }
      const t = e.target as HTMLElement | null
      if (e.key === '/' && !e.metaKey && !e.ctrlKey && t && !/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && !t.isContentEditable) { e.preventDefault(); document.getElementById('top-q')?.focus() }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) { d.showModal(); setQ(''); setI(0) }
    if (!open && d.open) d.close()
  }, [open])

  const go = (href: string) => { setOpen(false); router.push(href) }
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="hidden h-9 items-center gap-2 rounded-md border border-line-strong bg-surface px-3 text-sm text-muted hover:bg-surface-2 sm:flex">
        Jump to <kbd className="num rounded border border-line px-1 text-xs">Ctrl K</kbd>
      </button>
      <dialog ref={ref} onClose={() => setOpen(false)} className="m-auto mt-[12vh] w-[min(560px,92vw)] rounded-lg border border-line-strong bg-surface p-0 text-ink shadow-xl backdrop:bg-black/40" aria-label="Command palette">
        <input
          autoFocus value={q} onChange={(e) => { setQ(e.target.value); setI(0) }} placeholder="Search contracts and pages"
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setI((n) => Math.min(n + 1, shown.length - 1)) }
            if (e.key === 'ArrowUp') { e.preventDefault(); setI((n) => Math.max(n - 1, 0)) }
            if (e.key === 'Enter' && shown[i]) go(shown[i]!.href)
          }}
          className="h-12 w-full border-b border-line bg-transparent px-4 text-sm outline-none" role="combobox" aria-expanded="true" aria-controls="palette-list" aria-activedescendant={shown[i] ? `pal-${i}` : undefined}
        />
        <ul id="palette-list" role="listbox" className="max-h-80 overflow-y-auto p-1.5">
          {shown.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted">Nothing matches.</li>}
          {shown.map((x, n) => (
            <li key={x.href + x.label} id={`pal-${n}`} role="option" aria-selected={n === i}>
              <button type="button" onClick={() => go(x.href)} onMouseEnter={() => setI(n)} className={`flex w-full items-center justify-between rounded px-3 py-2 text-left text-sm ${n === i ? 'bg-surface-2' : ''}`}>
                <span>{x.label}</span><span className="text-xs text-muted">{x.hint}</span>
              </button>
            </li>
          ))}
        </ul>
      </dialog>
    </>
  )
}
