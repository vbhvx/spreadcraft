import { HelpSearch } from '@/components/app/help-search'
import { ActionForm, Field, Input, Textarea } from '@/components/ui/form'
import { PageHead, Panel } from '@/components/ui/bits'
import { ARTICLES } from '@/lib/help'
import { requireViewer } from '@/server/session'
import { newThreadAction } from '@/app/(app)/w/[ws]/inbox/actions'

export const metadata = { title: 'Help and support' }

export default async function Help() {
  await requireViewer()
  return (
    <>
      <PageHead title="Help and support" sub="Short answers about reading rules, trading, resolution and your account." />
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <HelpSearch articles={ARTICLES} />
        <Panel title="Ask support">
          <p className="mb-3 text-sm text-ink-2">Opens a thread in your inbox. This is a simulated desk: it saves your message and acknowledges it.</p>
          <ActionForm action={newThreadAction} submit="Send"><Field label="Subject" htmlFor="hs"><Input id="hs" name="subject" required maxLength={140} /></Field><Field label="What happened?" htmlFor="hb"><Textarea id="hb" name="body" required maxLength={4000} /></Field></ActionForm>
        </Panel>
      </div>
    </>
  )
}
