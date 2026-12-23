import { totp } from '@/server/totp'
import { describe, expect, it } from 'vitest'
import { one, query } from '@/server/db'
import { beginTotpSetup, completeMfa, confirmTotpSetup, createSession, deactivateAccount, deleteAccount, logIn, oauthSignIn, requestPasswordReset, resetPassword, resolveSession, revokeOtherSessions, signUp, updateProfile } from '@/server/identity'
import { latestMail } from '@/server/mail'
import { addCard, cancelAtPeriodEnd, changePlan, resumeSubscription, settleSubscription } from '@/server/billing'
import { authenticateKey, createApiKey, revokeApiKey } from '@/server/apikeys'
import { resetLimits } from '@/server/ratelimit'
import { verifyAuditChain, userScope } from '@/server/audit'
import { createScenario, createStrategy, saveRun } from '@/server/sims'
import { saveOnboardingConfig, saveOnboardingPreferences, saveOnboardingProfile, finishOnboarding } from '@/server/dashboard'
import { addMember, removeMember, setMemberRole, listMembers, deleteWorkspace, createTeamWorkspace, getWorkspace } from '@/server/workspaces'
import { createThread, getThread, reply, setStatus, listThreads } from '@/server/inbox'
import { listNotifications, markAllRead, notify, unreadCount } from '@/server/notifications'
import { PASSWORD, DAY, ctx, mkKey, mkUser } from './helpers'
import { SCENARIO_PRESETS, STRATEGY_PRESETS } from '@/engine'

describe('accounts', () => {
  it('signs up with only name, email and password, refuses duplicates and weak passwords, locks after repeated failures', async () => {
    const u = await mkUser({ verified: false })
    expect(u.user.email_verified_at).toBeNull()
    await expect(signUp({ email: u.email, password: PASSWORD }, ctx)).rejects.toMatchObject({ status: 409 })
    await expect(signUp({ email: 'not-an-email', password: PASSWORD }, ctx)).rejects.toMatchObject({ status: 400 })
    await expect(signUp({ email: 'weak@b.test', password: 'password123' }, ctx)).rejects.toMatchObject({ status: 400 })
    await expect(signUp({ email: 'short@b.test', password: 'abc' }, ctx)).rejects.toMatchObject({ status: 400 })
    resetLimits()
    for (let i = 0; i < 5; i++) await logIn(u.email, 'wrong password!!', ctx).catch(() => {})
    await expect(logIn(u.email, PASSWORD, ctx)).rejects.toMatchObject({ status: 429 })
  })

  it('stores only hashed session tokens and revokes them server-side', async () => {
    const u = await mkUser()
    const s = await createSession(u.user.id, ctx)
    const row = await one<{ token_hash: string }>('SELECT token_hash FROM sessions WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1', [u.user.id])
    expect(row!.token_hash).not.toContain(s.token)
    const info = (await resolveSession(s.token))!
    await query('UPDATE sessions SET revoked_at = now() WHERE id = $1', [info.id])
    expect(await resolveSession(s.token)).toBeNull()
  })

  it('password reset signs everyone out; sessions can be revoked', async () => {
    const u = await mkUser()
    const l = await logIn(u.email, PASSWORD, ctx)
    expect(l.kind).toBe('ok')
    const tok = l.kind === 'ok' ? l.token : ''
    expect(await resolveSession(tok)).not.toBeNull()
    await requestPasswordReset(u.email, ctx)
    const link = new URL((await latestMail(u.email))!.link!)
    await resetPassword(link.searchParams.get('token')!, 'a brand new passphrase 77', ctx)
    expect(await resolveSession(tok)).toBeNull()
    await expect(resetPassword(link.searchParams.get('token')!, 'another passphrase 88', ctx)).rejects.toMatchObject({ status: 400 })
    resetLimits()
    expect((await logIn(u.email, 'a brand new passphrase 77', ctx)).kind).toBe('ok')
    const s1 = await createSession(u.user.id, ctx)
    const s2 = await createSession(u.user.id, ctx)
    const info = (await resolveSession(s1.token))!
    expect(await revokeOtherSessions(u.user.id, info.id)).toBeGreaterThanOrEqual(1)
    expect(await resolveSession(s2.token)).toBeNull()
  })

  it('two-factor: authenticator code and recovery code, each recovery code once', async () => {
    const u = await mkUser()
    const { secret } = await beginTotpSetup(u.user)
    const code = () => totp(secret)
    const codes = await confirmTotpSetup(u.user, code())
    resetLimits()
    const l = await logIn(u.email, PASSWORD, ctx)
    expect(l.kind).toBe('mfa')
    if (l.kind !== 'mfa') return
    const pending = (await resolveSession(l.token))!
    expect(pending.mfaPending).toBe(true)
    expect(await completeMfa(pending.id, pending.user, '000000')).toBe(false)
    expect(await completeMfa(pending.id, pending.user, codes[0]!)).toBe(true)
    expect((await resolveSession(l.token))!.mfaPending).toBe(false)
    const l2 = await logIn(u.email, PASSWORD, ctx)
    const p2 = l2.kind === 'mfa' ? (await resolveSession(l2.token))! : undefined
    expect(await completeMfa(p2!.id, p2!.user, codes[0]!)).toBe(false)
    expect(await completeMfa(p2!.id, p2!.user, code())).toBe(true)
  })

  it('deactivation stops sessions and API keys and offers reactivation; deletion removes everything', async () => {
    const u = await mkUser()
    const sc = await createScenario(u.actor, u.ws, { name: 'S', params: SCENARIO_PRESETS.baseline })
    await saveRun(u.actor, u.ws, { scenarioId: sc.id, strategy: STRATEGY_PRESETS.baseline })
    const k = await mkKey(u, ['read', 'run'])
    const s = await createSession(u.user.id, ctx)
    await expect(deactivateAccount(u.user, 'wrong wrong wrong', ctx)).rejects.toMatchObject({ status: 401 })
    await deactivateAccount(u.user, PASSWORD, ctx)
    expect(await resolveSession(s.token)).toBeNull()
    expect(await authenticateKey(`Bearer ${k.key}`)).toBeNull()
    expect((await one<{ n: number }>('SELECT count(*)::int AS n FROM scenarios WHERE workspace_id = $1', [u.ws.id]))!.n).toBe(2) // data is kept
    resetLimits()
    expect((await logIn(u.email, PASSWORD, ctx)).kind).toBe('reactivate')
    expect((await logIn(u.email, PASSWORD, ctx, { reactivate: true })).kind).toBe('ok')
    await expect(deleteAccount(u.user, 'nope nope nope nope', ctx)).rejects.toMatchObject({ status: 401 })
    await deleteAccount(u.user, PASSWORD, ctx)
    expect(await one('SELECT 1 AS x FROM users WHERE id = $1', [u.user.id])).toBeUndefined()
    for (const t of ['scenarios', 'strategies', 'runs', 'api_keys', 'workspaces']) {
      expect((await one<{ n: number }>(`SELECT count(*)::int AS n FROM ${t} WHERE ${t === 'api_keys' ? 'user_id' : t === 'workspaces' ? 'id' : 'workspace_id'} = $1`, [t === 'api_keys' ? u.user.id : u.ws.id]))!.n, t).toBe(0)
    }
    resetLimits()
    await expect(logIn(u.email, PASSWORD, ctx)).rejects.toMatchObject({ status: 401 })
  })

  it('simulated OAuth links by verified email and creates verified accounts with a workspace', async () => {
    const u = await mkUser()
    const a = await oauthSignIn('google', 'g-1', u.email, 'Same Person', ctx)
    expect(a.userId).toBe(u.user.id)
    const fresh = await oauthSignIn('github', 'gh-9', `oauth-${crypto.randomUUID().slice(0, 6)}@example.test`, 'New Person', ctx)
    expect(fresh.created).toBe(true)
    const s = (await resolveSession(fresh.token))!
    expect(s.user.email_verified_at).not.toBeNull()
    expect(await getWorkspace((await one<{ slug: string }>('SELECT slug FROM workspaces WHERE owner_id = $1', [s.user.id]))!.slug, s.user.id)).not.toBeNull()
  })

  it('profile: time zone and risk profile validate', async () => {
    const u = await mkUser()
    await updateProfile(u.user.id, { timezone: 'Asia/Kolkata', default_risk: 'cautious', theme: 'dark', locale: 'de', name: 'Renamed' })
    expect((await one<{ timezone: string; default_risk: string }>('SELECT timezone, default_risk FROM users WHERE id = $1', [u.user.id]))).toEqual({ timezone: 'Asia/Kolkata', default_risk: 'cautious' })
    await expect(updateProfile(u.user.id, { timezone: 'Mars/Base' })).rejects.toMatchObject({ status: 400 })
  })

  it('the audit log is a verifiable hash chain', async () => {
    const u = await mkUser()
    await mkKey(u)
    expect((await verifyAuditChain(userScope(u.user.id))).ok).toBe(true)
    await query(`UPDATE audit_log SET target = 'tampered' WHERE scope = $1 AND action = 'api_key.create'`, [userScope(u.user.id)])
    expect((await verifyAuditChain(userScope(u.user.id))).ok).toBe(false)
  })
})

describe('onboarding', () => {
  it('four steps in order, and finishing sets the workspace configuration', async () => {
    const u = await mkUser({ onboarded: false })
    await expect(finishOnboarding(u.user)).rejects.toMatchObject({ status: 409 })
    await expect(saveOnboardingProfile(u.user, { name: 'N', org: 'O', role: 'wizard' })).rejects.toMatchObject({ status: 400 })
    await saveOnboardingProfile(u.user, { name: 'Noor', org: 'School', role: 'student' })
    await saveOnboardingPreferences(u.user, { theme: 'dark', risk: 'aggressive', runFinished: true, forked: false, product: false })
    await expect(saveOnboardingConfig(u.user, { name: 'Lab', bankroll: 5, seed: 1 })).rejects.toMatchObject({ status: 400 })
    await saveOnboardingConfig(u.user, { name: 'Noor lab', bankroll: 2500, seed: 7 })
    await finishOnboarding(u.user)
    const w = (await one<{ name: string; default_bankroll: number; default_seed: number }>('SELECT name, default_bankroll, default_seed::int AS default_seed FROM workspaces WHERE id = $1', [u.ws.id]))!
    expect(w).toEqual({ name: 'Noor lab', default_bankroll: 2500, default_seed: 7 })
    expect((await one<{ onboarding_done: boolean; default_risk: string; role_title: string }>('SELECT onboarding_done, default_risk, role_title FROM users WHERE id = $1', [u.user.id]))).toEqual({ onboarding_done: true, default_risk: 'aggressive', role_title: 'student' })
  })
})

describe('keys and billing', () => {
  it('keys need a verified email and the password, are shown once, bound to a workspace, and stop when revoked', async () => {
    const un = await mkUser({ verified: false })
    await expect(createApiKey(un.user, un.ws.id, 'k', ['read'], PASSWORD)).rejects.toMatchObject({ status: 403 })
    const u = await mkUser()
    await expect(createApiKey(u.user, u.ws.id, 'k', ['read'], 'wrong password here')).rejects.toMatchObject({ status: 401 })
    const k = await createApiKey(u.user, u.ws.id, 'k', ['read'], PASSWORD)
    expect(k.key).toMatch(/^spk_live_[0-9a-f]{8}_/)
    expect((await one<{ key_hash: string }>('SELECT key_hash FROM api_keys WHERE id = $1', [k.row.id]))!.key_hash).not.toContain(k.key.slice(-20))
    expect((await authenticateKey(`Bearer ${k.key}`))!.workspaceId).toBe(u.ws.id)
    await revokeApiKey(u.user, k.row.id, PASSWORD)
    expect(await authenticateKey(`Bearer ${k.key}`)).toBeNull()
  })

  it('simulated billing: needs a card, upgrades now, downgrades and cancels at period end, resumes, renews with an invoice', async () => {
    const u = await mkUser()
    await expect(changePlan(u.user, 'pro')).rejects.toMatchObject({ status: 422 })
    await expect(addCard(u.user, { number: '4242 4242 4242 4241', exp: '12/40', holder: 'A B' })).rejects.toMatchObject({ status: 400 })
    await addCard(u.user, { number: '4242 4242 4242 4242', exp: '12/40', holder: 'A B' })
    expect(await changePlan(u.user, 'pro')).toEqual({ effective: 'now', plan: 'pro' })
    expect((await query('SELECT * FROM invoices WHERE user_id = $1', [u.user.id])).length).toBe(1)
    expect(JSON.stringify(await query('SELECT * FROM payment_cards WHERE user_id = $1', [u.user.id]))).not.toContain('4242424242424242')
    await cancelAtPeriodEnd(u.user)
    await resumeSubscription(u.user)
    expect((await settleSubscription(u.user.id, new Date(Date.now() + 31 * DAY))).plan).toBe('pro')
    expect((await query('SELECT 1 FROM invoices WHERE user_id = $1', [u.user.id])).length).toBe(2)
    await cancelAtPeriodEnd(u.user)
    expect((await settleSubscription(u.user.id, new Date(Date.now() + 62 * DAY))).plan).toBe('free')
  })

  it('a downgrade must fit what the workspace already holds', async () => {
    const u = await mkUser()
    await addCard(u.user, { number: '4242424242424242', exp: '12/40', holder: 'A B' })
    await changePlan(u.user, 'pro')
    for (let i = 0; i < 20; i++) await createStrategy(u.actor, u.ws, { name: `S${i}`, params: STRATEGY_PRESETS.baseline })
    await expect(changePlan(u.user, 'free')).rejects.toMatchObject({ status: 422 })
  })
})

describe('workspace members and roles', () => {
  it('owner adds people by email, sets roles, removes them; plan caps people; outsiders and members cannot manage', async () => {
    const owner = await mkUser()
    const a = await mkUser()
    const b = await mkUser()
    const c = await mkUser()
    const d = await mkUser()
    await addMember(owner.user.id, owner.ws.slug, a.email, 'member')
    await addMember(owner.user.id, owner.ws.slug, b.email, 'viewer')
    await expect(addMember(owner.user.id, owner.ws.slug, c.email)).rejects.toMatchObject({ status: 402 }) // Free: 3 people
    await expect(addMember(a.user.id, owner.ws.slug, d.email)).rejects.toMatchObject({ status: 403 })
    await expect(setMemberRole(a.user.id, owner.ws.slug, b.user.id, 'admin')).rejects.toMatchObject({ status: 403 })
    await setMemberRole(owner.user.id, owner.ws.slug, a.user.id, 'admin')
    expect((await listMembers(owner.ws.id)).map((m) => m.role).sort()).toEqual(['admin', 'owner', 'viewer'])
    await removeMember(owner.user.id, owner.ws.slug, b.user.id)
    await expect(removeMember(owner.user.id, owner.ws.slug, owner.user.id)).rejects.toMatchObject({ status: 409 })
    await expect(addMember(owner.user.id, owner.ws.slug, 'nobody@example.test')).rejects.toMatchObject({ status: 404 })
    await expect(deleteWorkspace(owner.user.id, owner.ws.slug)).rejects.toMatchObject({ status: 409 })
    const t = await createTeamWorkspace(owner.user.id, 'Desk')
    await deleteWorkspace(owner.user.id, t.slug)
    expect(await getWorkspace(t.slug, owner.user.id)).toBeNull()
  })
})

describe('notifications and inbox', () => {
  it('respects preferences, dedupes, and marks all read', async () => {
    const u = await mkUser()
    expect(await notify(u.user.id, 'run_finished', 'Done', '', undefined, 'k1', u.ws.id)).toBe(true)
    expect(await notify(u.user.id, 'run_finished', 'Done', '', undefined, 'k1', u.ws.id)).toBe(false)
    await updateProfile(u.user.id, { notif_prefs: { run_finished: false, forked: true, product: false } })
    expect(await notify(u.user.id, 'run_finished', 'Muted', '', undefined, undefined, u.ws.id)).toBe(false)
    expect(await notify(u.user.id, 'security', 'Always', '')).toBe(true)
    expect(await unreadCount(u.user.id, u.ws.id)).toBe(2)
    await markAllRead(u.user.id, u.ws.id)
    expect(await unreadCount(u.user.id, u.ws.id)).toBe(0)
    expect((await listNotifications(u.user.id, u.ws.id)).length).toBe(2)
  })
  it('support threads: new, reply, close, reopen, and not visible to others', async () => {
    const u = await mkUser()
    const o = await mkUser()
    const id = await createThread(u.user.id, 'Spread question', 'How wide should I go?', u.ws.id)
    await reply(u.user.id, id, 'More detail')
    await setStatus(u.user.id, id, 'closed')
    await expect(reply(u.user.id, id, 'late')).rejects.toMatchObject({ status: 409 })
    await setStatus(u.user.id, id, 'open')
    expect((await getThread(u.user.id, id))!.messages.length).toBe(3)
    expect(await getThread(o.user.id, id)).toBeUndefined()
    expect((await listThreads(u.user.id, u.ws.id)).length).toBe(1)
  })
})
