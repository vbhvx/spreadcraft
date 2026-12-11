import pg from 'pg'
import { env } from './env'

pg.types.setTypeParser(20, (v) => Number(v)) // bigint -> number: seqs and counters stay far below 2^53

type G = typeof globalThis & { __scPool?: pg.Pool }
const g = globalThis as G

export function pool(): pg.Pool {
  g.__scPool ??= new pg.Pool({ connectionString: env().DATABASE_URL, max: 10, idleTimeoutMillis: 20_000 })
  return g.__scPool
}

export async function query<R extends pg.QueryResultRow = any>(text: string, params: unknown[] = []): Promise<R[]> {
  return (await pool().query<R>(text, params)).rows
}

export async function one<R extends pg.QueryResultRow = any>(text: string, params: unknown[] = []): Promise<R | undefined> {
  return (await pool().query<R>(text, params)).rows[0]
}

export interface Tx {
  rows<R extends pg.QueryResultRow = any>(text: string, params?: unknown[]): Promise<R[]>
  one<R extends pg.QueryResultRow = any>(text: string, params?: unknown[]): Promise<R | undefined>
}

export async function tx<T>(fn: (t: Tx) => Promise<T>, opts: { serializable?: boolean } = {}): Promise<T> {
  const c = await pool().connect()
  try {
    await c.query(opts.serializable ? 'BEGIN ISOLATION LEVEL SERIALIZABLE' : 'BEGIN')
    const t: Tx = {
      rows: async (text, params = []) => (await c.query(text, params)).rows,
      one: async (text, params = []) => (await c.query(text, params)).rows[0],
    }
    const out = await fn(t)
    await c.query('COMMIT')
    return out
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {})
    throw e
  } finally {
    c.release()
  }
}
