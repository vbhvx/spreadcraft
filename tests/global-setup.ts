/** Rebuilds the schema from the migrations before the suite, so every run starts from a known state. Refuses any database that is not clearly a scratch one. */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import pg from 'pg'

export default async function setup() {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('Set DATABASE_URL to a scratch database before running the tests (see README)')
  const name = new URL(url).pathname.slice(1)
  if (!/(^build_|_test$|^test_)/.test(name)) throw new Error(`Refusing to reset database "${name}": tests only run against a database named build_*, test_* or *_test`)
  const c = new pg.Client({ connectionString: url })
  await c.connect()
  await c.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;')
  const dir = join(process.cwd(), 'db', 'migrations')
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) await c.query(readFileSync(join(dir, f), 'utf8'))
  await c.end()
}
