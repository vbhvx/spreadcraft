import { clsx } from 'clsx'
export const cn = (...a: Parameters<typeof clsx>): string => clsx(a)
