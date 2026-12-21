'use client'
import { useState } from 'react'
import { Field, Input, Textarea } from '@/components/ui/form'
import { Button } from '@/components/ui/button'

export function ContactForm() {
  const [done, setDone] = useState(false)
  function go(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    const body = `${fd.get('message')}\n\nFrom: ${fd.get('name')} <${fd.get('email')}>`
    window.location.href = `mailto:hello@spreadcraft.example?subject=${encodeURIComponent(String(fd.get('subject')))}&body=${encodeURIComponent(body)}`
    setDone(true)
  }
  return (
    <form onSubmit={go} className="space-y-4">
      <Field label="Your name" htmlFor="c-name"><Input id="c-name" name="name" required maxLength={100} /></Field>
      <Field label="Your email" htmlFor="c-email"><Input id="c-email" name="email" type="email" required /></Field>
      <Field label="Subject" htmlFor="c-sub"><Input id="c-sub" name="subject" required maxLength={140} /></Field>
      <Field label="Message" htmlFor="c-msg"><Textarea id="c-msg" name="message" required maxLength={4000} /></Field>
      <Button type="submit">Open in my email app</Button>
      {done && <p role="status" className="text-sm text-ink-2">Your email app should have opened. If not, write to hello@spreadcraft.example (a placeholder address in this build).</p>}
    </form>
  )
}
