'use client'
import { startTransition, useActionState, useEffect, useRef } from 'react'
import { cn } from '@/lib/cn'
import { Button } from './button'

export interface FormState { ok?: string; error?: string; secret?: string; codes?: string[]; redirect?: string }
export type FormAction = (prev: FormState, fd: FormData) => Promise<FormState>

/** A server-action form with a live status line. Clears itself on success unless `keep` is set. */
export function ActionForm({
  action, children, submit, variant = 'primary', className, keep, pendingLabel, hideSubmit,
}: {
  action: FormAction
  children?: React.ReactNode
  submit?: string
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost'
  className?: string
  keep?: boolean
  pendingLabel?: string
  hideSubmit?: boolean
}) {
  const [state, run, pending] = useActionState(action, {})
  const ref = useRef<HTMLFormElement>(null)
  useEffect(() => {
    if (state.ok && !keep) ref.current?.reset()
    if (state.redirect) window.location.assign(state.redirect)
  }, [state, keep])
  return (
    <form
      ref={ref}
      // Submitting through a transition (not the `action` prop) keeps what the user typed when the server says no.
      onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => run(fd)) }}
      className={cn('space-y-4', className)}
    >
      {children}
      {state.error && <p role="alert" className="text-sm text-err">{state.error}</p>}
      {state.ok && <p role="status" className="text-sm text-ok">{state.ok}</p>}
      {state.secret && <p className="num text-sm break-all rounded border border-line bg-surface-2 p-2">{state.secret}</p>}
      {state.codes && (
        <div className="rounded border border-line bg-surface-2 p-3">
          <p className="text-sm font-medium">Recovery codes. Each works once. Store them now; they are not shown again.</p>
          <ul className="num mt-2 grid grid-cols-2 gap-x-6 gap-y-1 text-sm">{state.codes.map((c) => <li key={c}>{c}</li>)}</ul>
        </div>
      )}
      {!hideSubmit && submit && <Button type="submit" variant={variant} disabled={pending}>{pending ? (pendingLabel ?? 'Working') : submit}</Button>}
    </form>
  )
}

export function Field({ label, hint, error, children, htmlFor }: { label: string; hint?: string; error?: string; children: React.ReactNode; htmlFor?: string }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-sm font-medium text-ink">{label}</label>
      {children}
      {hint && <p className="text-xs text-muted">{hint}</p>}
      {error && <p className="text-xs text-err">{error}</p>}
    </div>
  )
}

const input = 'w-full h-10 rounded-md border border-line-strong bg-surface px-3 text-sm text-ink placeholder:text-muted focus:border-accent disabled:opacity-60'
export const Input = ({ className, ...p }: React.InputHTMLAttributes<HTMLInputElement>) => <input className={cn(input, className)} {...p} />
export const Select = ({ className, ...p }: React.SelectHTMLAttributes<HTMLSelectElement>) => <select className={cn(input, 'pr-8', className)} {...p} />
export const Textarea = ({ className, ...p }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea className={cn(input, 'h-auto min-h-24 py-2', className)} {...p} />
export const Check = ({ label, ...p }: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) => (
  <label className="flex items-center gap-2 text-sm text-ink-2"><input type="checkbox" className="size-4 accent-[var(--accent)]" {...p} />{label}</label>
)
