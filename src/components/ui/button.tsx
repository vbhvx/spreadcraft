import Link from 'next/link'
import { cn } from '@/lib/cn'

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost'
const base = 'inline-flex items-center justify-center gap-2 rounded-md px-4 h-10 text-sm font-medium transition-colors disabled:opacity-50 disabled:pointer-events-none select-none whitespace-nowrap'
const variants: Record<Variant, string> = {
  primary: 'bg-accent text-accent-ink hover:opacity-90',
  secondary: 'bg-surface text-ink border border-line-strong hover:bg-surface-2',
  danger: 'bg-err text-white hover:opacity-90',
  ghost: 'text-ink-2 hover:bg-surface-2',
}
export const buttonClass = (v: Variant = 'primary', extra?: string) => cn(base, variants[v], extra)

export function Button({ variant = 'primary', className, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button className={buttonClass(variant, className)} {...p} />
}

export function LinkButton({ variant = 'primary', className, href, ...p }: React.ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link href={href} className={buttonClass(variant, className)} {...p} />
}
