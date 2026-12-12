'use server'
import { revalidatePath } from 'next/cache'
import { asViewer, str } from '@/app/_lib'
import { createThread, reply, setStatus } from '@/server/inbox'
import { getWorkspace, homeWorkspace } from '@/server/workspaces'
import type { FormState } from '@/components/ui/form'

export async function newThreadAction(_p: FormState, fd: FormData): Promise<FormState> {
  return asViewer(async (v) => {
    const ws = (str(fd, 'ws') && (await getWorkspace(str(fd, 'ws'), v.user.id))) || (await homeWorkspace(v.user.id))
    const id = await createThread(v.user.id, str(fd, 'subject'), str(fd, 'body'), ws?.id)
    revalidatePath('/', 'layout')
    return { redirect: `/w/${ws?.slug}/inbox?t=${id}` }
  })
}
export async function replyAction(_p: FormState, fd: FormData): Promise<FormState> {
  return asViewer(async (v) => { await reply(v.user.id, str(fd, 'id'), str(fd, 'body')); revalidatePath('/', 'layout'); return { ok: 'Sent.' } })
}
export async function statusAction(fd: FormData): Promise<void> {
  await asViewer(async (v) => { await setStatus(v.user.id, str(fd, 'id'), str(fd, 'status') === 'closed' ? 'closed' : 'open'); revalidatePath('/', 'layout') })
}
