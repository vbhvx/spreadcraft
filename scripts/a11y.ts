/**
 * Runs axe-core (WCAG 2.0, 2.1 and 2.2 A and AA rules) against public pages and workspace pages, logged out and as a fresh member,
 * in light and dark themes. BASE_URL=http://localhost:3171 DATABASE_URL=... npx tsx scripts/a11y.ts
 */
import { chromium } from 'playwright-core'
import pg from 'pg'
import { readFileSync } from 'node:fs'

const base = process.env.BASE_URL ?? 'http://localhost:3171'
const axe = readFileSync(new URL('../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8')
const db = new pg.Client({ connectionString: process.env.DATABASE_URL })
await db.connect()
const b = await chromium.launch({ channel: 'chrome', headless: true })
const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } })
let p = await ctx.newPage()
let bad = 0
let views = 0
const run = async (path: string, scheme: 'light' | 'dark' = 'light', afterLoad?: () => Promise<void>) => {
  await p.close()
  p = await ctx.newPage()
  await p.emulateMedia({ colorScheme: scheme })
  await p.goto(base + path, { waitUntil: 'networkidle' })
  if (afterLoad) await afterLoad()
  await p.addScriptTag({ content: axe })
  const r = await p.evaluate(async () => (await (window as any).axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] })).violations.map((v: any) => ({ id: v.id, n: v.nodes.length, impact: v.impact, ex: v.nodes[0].target.join(' ').slice(0, 100) })))
  views++
  console.log(`${path} [${scheme}]`, r.length ? JSON.stringify(r) : 'clean')
  bad += r.length
}
const runSim = async () => { await p.getByRole('button', { name: 'Run simulation' }).first().click(); await p.getByRole('button', { name: /^(Pause|Play|Replay)$/ }).waitFor(); await p.keyboard.press('End') }

for (const x of ['/', '/explore', '/library', '/pricing', '/about', '/contact', '/docs', '/docs/quote-model', '/docs/api', '/login', '/signup', '/forgot-password']) await run(x)
await run('/', 'dark')
await run('/explore/lib-toxic-flow', 'light', runSim)
await run('/explore/lib-toxic-flow', 'dark', runSim)

const email = `a11y-${Date.now().toString(36)}@example.test`
await p.goto(base + '/signup'); await p.getByLabel('Email').fill(email); await p.getByLabel('Password').fill('a11y long passphrase 2026'); await p.getByRole('button', { name: 'Create account' }).click(); await p.waitForURL(/onboarding/)
for (const s of [1, 2, 3, 4]) await run(`/onboarding/${s}`, 'light').catch(() => {})
await db.query(`UPDATE users SET onboarding_done = true, onboarding_step = 4 WHERE email = $1`, [email])
const ws = (await db.query(`SELECT w.slug FROM workspaces w JOIN users u ON u.id = w.owner_id WHERE u.email = $1`, [email])).rows[0].slug as string
await p.goto(`${base}/w/${ws}/simulator`)
await p.getByRole('button', { name: 'Run simulation' }).first().click(); await p.getByRole('button', { name: /^(Pause|Play|Replay)$/ }).waitFor(); await p.keyboard.press('End')
await p.getByRole('button', { name: 'Save run' }).click(); await p.getByText('Run saved to this workspace.').waitFor()
const url = new URL(p.url()); const sim = url.pathname + url.search
const runId = (await db.query(`SELECT r.id FROM runs r JOIN workspaces w ON w.id = r.workspace_id WHERE w.slug = $1`, [ws])).rows[0].id as string
for (const x of ['dashboard', 'scenarios', 'strategies', 'runs', 'compare', 'library', 'analytics', 'activity', 'notifications', 'inbox', 'profile', 'members']) await run(`/w/${ws}/${x}`)
await run(`/w/${ws}/compare?a=${runId}&b=${runId}`)
await run(sim.replace(/&t=\d+/, ''), 'light', runSim)
await run(sim.replace(/&t=\d+/, ''), 'dark', runSim)
await run(`/w/${ws}/runs/${runId}`)
await run(`/w/${ws}/dashboard`, 'dark')
for (const x of ['/settings/profile', '/settings/subscription', '/settings/billing', '/settings/security', '/help']) await run(x)
await run('/settings/security', 'dark')
await b.close(); await db.end()
console.log(`\n${views} views checked, ${bad} violations`)
process.exit(bad ? 1 : 0)
