/** Simulated billing: plans, cards, invoices and period handling exist, but no card is ever charged and no number is stored. */
import { audit, userScope } from './audit'
import { confirmPassword } from './identity'
import type { UserRow } from './identity'
import { one, query, tx } from './db'
import { AppError } from './errors'
import { PLANS, PLAN_ORDER, isPlanId } from '@/lib/plans'
import type { PlanId } from '@/lib/plans'

export interface Subscription { user_id: string; plan: PlanId; status: 'active' | 'canceled'; period_start: Date; period_end: Date; cancel_at_period_end: boolean; scheduled_plan: PlanId | null }
export interface Card { id: string; brand: string; last4: string; exp_month: number; exp_year: number; holder: string; is_default: boolean }
export interface Invoice { id: string; number: string; plan: string; amount_cents: number; status: string; description: string; card_last4: string | null; created_at: Date }

const PERIOD_MS = 30 * 86_400_000

async function invoice(t: { one: typeof one }, uid: string, plan: PlanId, desc: string, cents: number, last4: string | null, at: Date) {
  const n = (await t.one<{ n: number }>('SELECT count(*)::int + 1 AS n FROM invoices', []))!.n
  await t.one(
    `INSERT INTO invoices(user_id, number, plan, amount_cents, description, card_last4, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
    [uid, `SC-${at.getUTCFullYear()}-${String(n).padStart(5, '0')}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`, plan, cents, desc, last4, at],
  )
}

/** Apply period rollover lazily: renew, switch to the scheduled plan, or end at period end. Safe to call on every read. */
export async function settleSubscription(userId: string, now = new Date()): Promise<Subscription> {
  return tx(async (t) => {
    let sub = (await t.one<Subscription>('SELECT * FROM subscriptions WHERE user_id = $1 FOR UPDATE', [userId]))!
    let guard = 0
    while (sub.period_end <= now && guard++ < 24) {
      let plan = sub.plan
      if (sub.cancel_at_period_end) plan = 'free'
      else if (sub.scheduled_plan) plan = sub.scheduled_plan
      const start = sub.period_end
      const end = new Date(start.getTime() + PERIOD_MS)
      const card = await t.one<{ last4: string }>('SELECT last4 FROM payment_cards WHERE user_id = $1 AND is_default', [userId])
      if (plan !== 'free' && !card) plan = 'free' // renewal needs a card; without one the workspace drops to Free
      if (plan !== 'free') await invoice(t, userId, plan, `${PLANS[plan].name} plan, renewal`, PLANS[plan].priceCents, card!.last4, start)
      sub = (await t.one<Subscription>(
        `UPDATE subscriptions SET plan = $2, status = 'active', period_start = $3, period_end = $4, cancel_at_period_end = false, scheduled_plan = NULL WHERE user_id = $1 RETURNING *`,
        [userId, plan, start, end],
      ))!
    }
    return sub
  })
}

export async function getSubscription(userId: string): Promise<Subscription> {
  return settleSubscription(userId)
}

/** A downgrade must fit what the account already uses: nothing is removed for you. */
async function assertFits(userId: string, target: PlanId): Promise<void> {
  const p = PLANS[target]
  const u = (await one<{ scenarios: number; strategies: number; members: number }>(
    `SELECT COALESCE(max(sc), 0)::int AS scenarios, COALESCE(max(st), 0)::int AS strategies, COALESCE(max(mem), 0)::int AS members FROM (
       SELECT (SELECT count(*) FROM scenarios s WHERE s.workspace_id = w.id) AS sc, (SELECT count(*) FROM strategies s WHERE s.workspace_id = w.id) AS st,
              (SELECT count(*) FROM workspace_members m WHERE m.workspace_id = w.id) AS mem FROM workspaces w WHERE w.owner_id = $1) x`,
    [userId],
  ))!
  const over = [u.scenarios > p.scenarios && `${u.scenarios} scenarios in one workspace (limit ${p.scenarios})`, u.strategies > p.strategies && `${u.strategies} strategies in one workspace (limit ${p.strategies})`, u.members > p.members && `${u.members} people in one workspace (limit ${p.members})`].filter(Boolean)
  if (over.length) throw new AppError('UNPROCESSABLE', `The ${p.name} plan does not fit what you use: ${over.join(', ')}. Remove some first.`)
}

export async function changePlan(user: UserRow, target: string): Promise<{ effective: 'now' | 'period_end'; plan: PlanId }> {
  const userId = user.id
  if (!isPlanId(target)) throw new AppError('BAD_REQUEST', 'Unknown plan.')
  const sub = await settleSubscription(userId)
  if (sub.plan === target && !sub.scheduled_plan) throw new AppError('CONFLICT', `You are already on ${PLANS[target].name}.`)
  const up = PLAN_ORDER.indexOf(target) > PLAN_ORDER.indexOf(sub.plan)
  if (target !== 'free' && up) {
    const card = await one<{ last4: string }>('SELECT last4 FROM payment_cards WHERE user_id = $1 AND is_default', [userId])
    if (!card) throw new AppError('UNPROCESSABLE', 'Add a payment card first. Billing is simulated, so any test card works.')
    await tx(async (t) => {
      await t.rows(
        `UPDATE subscriptions SET plan = $2, status = 'active', cancel_at_period_end = false, scheduled_plan = NULL, period_start = now(), period_end = now() + interval '30 days' WHERE user_id = $1`,
        [userId, target],
      )
      await invoice(t, userId, target, `${PLANS[target].name} plan, upgrade`, PLANS[target].priceCents, card.last4, new Date())
    })
    await audit({ scope: userScope(userId), actorType: 'user', actorId: user.id, actorLabel: user.handle, action: 'billing.upgrade', metadata: { from: sub.plan, to: target } })
    return { effective: 'now', plan: target }
  }
  await assertFits(userId, target)
  await query(`UPDATE subscriptions SET scheduled_plan = $2, cancel_at_period_end = false WHERE user_id = $1`, [userId, target === sub.plan ? null : target])
  await audit({ scope: userScope(userId), actorType: 'user', actorId: user.id, actorLabel: user.handle, action: 'billing.downgrade', metadata: { from: sub.plan, to: target } })
  return { effective: 'period_end', plan: target }
}

export async function cancelAtPeriodEnd(user: UserRow): Promise<void> {
  const userId = user.id
  const sub = await settleSubscription(userId)
  if (sub.plan === 'free') throw new AppError('CONFLICT', 'The Free plan has nothing to cancel.')
  await assertFits(userId, 'free')
  await query('UPDATE subscriptions SET cancel_at_period_end = true, scheduled_plan = NULL WHERE user_id = $1', [userId])
  await audit({ scope: userScope(userId), actorType: 'user', actorId: user.id, actorLabel: user.handle, action: 'billing.cancel', metadata: { plan: sub.plan } })
}

export async function resumeSubscription(user: UserRow): Promise<void> {
  const userId = user.id
  await query('UPDATE subscriptions SET cancel_at_period_end = false, scheduled_plan = NULL WHERE user_id = $1', [userId])
  await audit({ scope: userScope(userId), actorType: 'user', actorId: user.id, actorLabel: user.handle, action: 'billing.resume' })
}

// ------------------------------------------------------------------------------------------------ cards

const luhn = (n: string) => {
  let sum = 0
  for (let i = 0; i < n.length; i++) {
    let d = Number(n[n.length - 1 - i])
    if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9 }
    sum += d
  }
  return sum % 10 === 0
}
const brandOf = (n: string) => (/^4/.test(n) ? 'Visa' : /^(5[1-5]|2[2-7])/.test(n) ? 'Mastercard' : /^3[47]/.test(n) ? 'Amex' : 'Card')

/** Only the brand and the last four digits are kept; the number itself is discarded immediately. */
export async function addCard(user: UserRow, input: { number: string; exp: string; holder: string }): Promise<void> {
  const userId = user.id
  const num = input.number.replace(/[\s-]/g, '')
  if (!/^\d{13,19}$/.test(num) || !luhn(num)) throw new AppError('BAD_REQUEST', 'That card number is not valid. For the simulation use 4242 4242 4242 4242.')
  const m = /^(\d{1,2})\s*\/\s*(\d{2}|\d{4})$/.exec(input.exp.trim())
  if (!m) throw new AppError('BAD_REQUEST', 'Enter the expiry as MM/YY.')
  const month = Number(m[1])
  const year = m[2]!.length === 2 ? 2000 + Number(m[2]) : Number(m[2])
  const now = new Date()
  if (month < 1 || month > 12 || year < now.getUTCFullYear() || (year === now.getUTCFullYear() && month < now.getUTCMonth() + 1)) throw new AppError('BAD_REQUEST', 'That card has expired.')
  const holder = input.holder.trim()
  if (!holder || holder.length > 80) throw new AppError('BAD_REQUEST', 'Enter the name on the card.')
  const first = !(await one('SELECT 1 AS x FROM payment_cards WHERE user_id = $1', [userId]))
  await query(
    'INSERT INTO payment_cards(user_id, brand, last4, exp_month, exp_year, holder, is_default) VALUES ($1,$2,$3,$4,$5,$6,$7)',
    [userId, brandOf(num), num.slice(-4), month, year, holder, first],
  )
  await audit({ scope: userScope(userId), actorType: 'user', actorId: user.id, actorLabel: user.handle, action: 'billing.card_add', metadata: { last4: num.slice(-4) } })
}

export async function removeCard(user: UserRow, cardId: string, password: string): Promise<void> {
  const userId = user.id
  await confirmPassword(user, password)
  const sub = await settleSubscription(userId)
  const cards = await listCards(userId)
  if (sub.plan !== 'free' && cards.length <= 1) throw new AppError('CONFLICT', 'Your plan needs a card. Add another first, or downgrade to Free.')
  await query('DELETE FROM payment_cards WHERE id = $1 AND user_id = $2', [cardId, userId])
  if (!(await one('SELECT 1 AS x FROM payment_cards WHERE user_id = $1 AND is_default', [userId]))) {
    await query('UPDATE payment_cards SET is_default = true WHERE id = (SELECT id FROM payment_cards WHERE user_id = $1 ORDER BY created_at LIMIT 1)', [userId])
  }
  await audit({ scope: userScope(userId), actorType: 'user', actorId: user.id, actorLabel: user.handle, action: 'billing.card_remove' })
}

export const listCards = (userId: string) =>
  query<Card>('SELECT id, brand, last4, exp_month, exp_year, holder, is_default FROM payment_cards WHERE user_id = $1 ORDER BY created_at', [userId])
export const listInvoices = (userId: string) =>
  query<Invoice>('SELECT id, number, plan, amount_cents, status, description, card_last4, created_at FROM invoices WHERE user_id = $1 ORDER BY created_at DESC', [userId])
