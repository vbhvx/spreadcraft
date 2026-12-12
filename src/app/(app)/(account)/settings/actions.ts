'use server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { asViewer, str } from '@/app/_lib'
import { createApiKey, revokeAllApiKeys, revokeApiKey } from '@/server/apikeys'
import { addCard, cancelAtPeriodEnd, changePlan, removeCard, resumeSubscription } from '@/server/billing'
import {
  beginTotpSetup, changePassword, confirmTotpSetup, deactivateAccount, deleteAccount, disableTotp, regenerateRecoveryCodes, revokeOtherSessions, revokeSession, setEmailOtp, updateProfile,
} from '@/server/identity'
import { clearSessionCookie } from '@/server/session'
import { getWorkspace } from '@/server/workspaces'
import { AppError } from '@/server/errors'
import { PLANS } from '@/lib/plans'
import type { FormState } from '@/components/ui/form'

// ------------------------------------------------------------------------------------------------ profile
export async function saveProfileAction(_p: FormState, fd: FormData): Promise<FormState> {
  return asViewer(async (v) => {
    await updateProfile(v.user.id, {
      name: str(fd, 'name'), org_name: str(fd, 'org'), role_title: str(fd, 'role') as never, default_risk: str(fd, 'risk') as never, locale: str(fd, 'locale'), timezone: str(fd, 'timezone'), theme: str(fd, 'theme') as never,
      notif_prefs: { run_finished: fd.get('n_run_finished') === 'on', forked: fd.get('n_forked') === 'on', product: fd.get('n_product') === 'on' },
    })
    revalidatePath('/', 'layout')
    return { ok: 'Saved.' }
  })
}

export async function deactivateAction(_p: FormState, fd: FormData): Promise<FormState> {
  return asViewer(async (v, _p2, ctx) => {
    await deactivateAccount(v.user, str(fd, 'password'), ctx)
    await clearSessionCookie()
    return { redirect: '/login' }
  })
}

export async function deleteAccountAction(_p: FormState, fd: FormData): Promise<FormState> {
  return asViewer(async (v, _p2, ctx) => {
    if (str(fd, 'confirm') !== 'delete') return { error: 'Type "delete" to confirm.' }
    await deleteAccount(v.user, str(fd, 'password'), ctx)
    await clearSessionCookie()
    return { redirect: '/login' }
  })
}

// -------------------------------------------------------------------------------------------------- billing
export async function changePlanAction(fd: FormData): Promise<void> {
  const r = await asViewer(async (v) => {
    const out = await changePlan(v.user, str(fd, 'plan'))
    revalidatePath('/', 'layout')
    return { ok: out.effective === 'now' ? `Now on ${PLANS[out.plan].name}.` : `${PLANS[out.plan].name} starts at the end of this period.` }
  })
  redirect(`/settings/subscription?${r.error ? `error=${encodeURIComponent(r.error)}` : `ok=${encodeURIComponent(r.ok ?? '')}`}`)
}
export async function cancelPlanAction(): Promise<void> {
  await asViewer(async (v) => { await cancelAtPeriodEnd(v.user); revalidatePath('/settings/subscription') })
}
export async function resumePlanAction(): Promise<void> {
  await asViewer(async (v) => { await resumeSubscription(v.user); revalidatePath('/settings/subscription') })
}
export async function addCardAction(_p: FormState, fd: FormData): Promise<FormState> {
  return asViewer(async (v) => {
    await addCard(v.user, { number: str(fd, 'number'), exp: str(fd, 'exp'), holder: str(fd, 'holder') })
    revalidatePath('/settings/billing')
    return { ok: 'Card saved (simulated: only the brand and last four digits are kept).' }
  })
}
export async function removeCardAction(_p: FormState, fd: FormData): Promise<FormState> {
  return asViewer(async (v) => { await removeCard(v.user, str(fd, 'id'), str(fd, 'password')); revalidatePath('/settings/billing'); return { ok: 'Card removed.' } })
}

// ------------------------------------------------------------------------------------------------ security
export async function beginTotpAction(_p: FormState, _fd: FormData): Promise<FormState> {
  return asViewer(async (v) => {
    const r = await beginTotpSetup(v.user)
    return { ok: 'Add this key to your authenticator app (time-based, 6 digits, 30 seconds), then enter the code below.', secret: `${r.secret}\n${r.uri}` }
  })
}
export async function confirmTotpAction(_p: FormState, fd: FormData): Promise<FormState> {
  return asViewer(async (v) => { const codes = await confirmTotpSetup(v.user, str(fd, 'code')); revalidatePath('/settings/security'); return { ok: 'Two-factor is on.', codes } })
}
export async function disableTotpAction(_p: FormState, fd: FormData): Promise<FormState> {
  return asViewer(async (v) => { await disableTotp(v.user, str(fd, 'password')); revalidatePath('/settings/security'); return { ok: 'Two-factor is off.' } })
}
export async function regenCodesAction(_p: FormState, fd: FormData): Promise<FormState> {
  return asViewer(async (v) => ({ ok: 'New recovery codes. The old ones no longer work.', codes: await regenerateRecoveryCodes(v.user, str(fd, 'password')) }))
}
export async function emailOtpAction(_p: FormState, fd: FormData): Promise<FormState> {
  return asViewer(async (v) => {
    const on = fd.get('enable') === '1'
    await setEmailOtp(v.user, on, str(fd, 'password'))
    revalidatePath('/settings/security')
    return { ok: on ? 'Emailed codes are on as a second step.' : 'Emailed codes are off.' }
  })
}
export async function changePasswordAction(_p: FormState, fd: FormData): Promise<FormState> {
  return asViewer(async (v) => {
    if (str(fd, 'next') !== str(fd, 'confirm')) return { error: 'The new passwords do not match.' }
    await changePassword(v.user, str(fd, 'current'), str(fd, 'next'), v.sessionId)
    return { ok: 'Password changed. Other sessions were signed out.' }
  })
}
export async function revokeSessionAction(fd: FormData): Promise<void> {
  await asViewer(async (v) => { await revokeSession(str(fd, 'id'), v.user.id); revalidatePath('/settings/security') })
}
export async function revokeOthersAction(): Promise<void> {
  await asViewer(async (v) => { await revokeOtherSessions(v.user.id, v.sessionId); revalidatePath('/settings/security') })
}

// ----------------------------------------------------------------------------------------------- api keys
export async function createKeyAction(_p: FormState, fd: FormData): Promise<FormState> {
  return asViewer(async (v) => {
    const scopes = ['read', 'run', 'write'].filter((x) => fd.get(`scope_${x}`) === 'on')
    const ws = await getWorkspace(str(fd, 'ws'), v.user.id)
    if (!ws) throw new AppError('NOT_FOUND', 'Workspace not found.')
    const { key } = await createApiKey(v.user, ws.id, str(fd, 'name'), scopes, str(fd, 'password'), str(fd, 'expires') ? Number(str(fd, 'expires')) : undefined)
    revalidatePath('/settings/security')
    return { ok: 'Copy the key now. It is shown once and only a hash is stored.', secret: key }
  })
}
export async function revokeKeyAction(_p: FormState, fd: FormData): Promise<FormState> {
  return asViewer(async (v) => { await revokeApiKey(v.user, str(fd, 'id'), str(fd, 'password')); revalidatePath('/settings/security'); return { ok: 'Key revoked. It stops working at once.' } })
}
export async function revokeAllKeysAction(_p: FormState, fd: FormData): Promise<FormState> {
  return asViewer(async (v) => { const n = await revokeAllApiKeys(v.user, str(fd, 'password')); revalidatePath('/settings/security'); return { ok: `${n} key${n === 1 ? '' : 's'} revoked.` } })
}
