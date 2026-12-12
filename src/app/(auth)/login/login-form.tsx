'use client'
import Link from 'next/link'
import { startTransition, useActionState, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/form'
import { loginAction } from '../actions'
import type { LoginState } from '../actions'

export function LoginForm({ next }: { next: string }) {
  const [state, run, pending] = useActionState<LoginState, FormData>(loginAction, {})
  useEffect(() => { if (state.redirect) window.location.assign(state.redirect) }, [state.redirect])
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const fd = new FormData(e.currentTarget)
        const who = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null
        if (who?.name) fd.set(who.name, who.value)
        startTransition(() => run(fd))
      }}
      className="mt-6 space-y-4"
    >
      <input type="hidden" name="next" value={next} />
      <Field label="Email" htmlFor="email"><Input id="email" name="email" type="email" autoComplete="email" required /></Field>
      <Field label="Password" htmlFor="password"><Input id="password" name="password" type="password" autoComplete="current-password" required /></Field>
      <p className="text-right text-sm"><Link href="/forgot-password" className="text-accent underline">Forgot password?</Link></p>
      {state.error && <p role="alert" className="text-sm text-err">{state.error}</p>}
      <div className="flex flex-col gap-2">
        {state.reactivate ? (
          <Button type="submit" name="reactivate" value="1" disabled={pending}>Reactivate and log in</Button>
        ) : (
          <Button type="submit" disabled={pending}>{pending ? 'Checking' : 'Log in'}</Button>
        )}
      </div>
    </form>
  )
}
