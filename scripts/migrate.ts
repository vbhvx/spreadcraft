/** Apply db/migrations/*.sql in order. Usage: DATABASE_URL=postgresql://... npm run db:migrate */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import pg from 'pg'

const url = process.env.DATABASE_URL
if (!url) throw new Error('DATABASE_URL is required')
const dir = join(process.cwd(), 'db', 'migrations')
const client = new pg.Client({ connectionString: url })
await client.connect()
await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())')
const done = new Set((await client.query('SELECT name FROM schema_migrations')).rows.map((r) => r.name as string))
for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
  if (done.has(f)) continue
  await client.query('BEGIN')
  try {
    await client.query(readFileSync(join(dir, f), 'utf8'))
    await client.query('INSERT INTO schema_migrations(name) VALUES ($1)', [f])
    await client.query('COMMIT')
    console.log('applied', f)
  } catch (e) {
    await client.query('ROLLBACK')
    throw e
  }
}
await client.end()
