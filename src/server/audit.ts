import { createHash } from 'node:crypto'
import { pool, tx } from './db'
import type { Tx } from './db'
import { canon } from '@/lib/canon'

export { canon }

/** Audit scopes: one hash chain per scope. A person's own actions chain under `u:<id>`; platform actions (resolutions, templates, roles) under `global`. */
export const userScope = (id: string): string => `u:${id}`

export interface AuditInput {
  scope: string
  actorType: 'user' | 'api_key' | 'system'
  actorId: string
  actorLabel: string
  action: string
  target?: string
  metadata?: Record<string, unknown>
  ip?: string
}

const hashRow = (prev: string, a: { actor_type: string; actor_id: string; action: string; target: string }, meta: string) =>
  createHash('sha256').update([prev, a.actor_type, a.actor_id, a.action, a.target, meta].join('|')).digest('hex')

/** Append one audit row on an open transaction, chained to the previous row of the same scope: hash = SHA-256(prev_hash | fields). */
export async function auditTx(t: Pick<Tx, 'rows'>, a: AuditInput): Promise<void> {
  await t.rows('SELECT pg_advisory_xact_lock(hashtext($1))', [a.scope])
  const prev = await t.rows<{ hash: string }>('SELECT hash FROM audit_log WHERE scope = $1 ORDER BY id DESC LIMIT 1', [a.scope])
  const prevHash: string = prev[0]?.hash ?? '0'.repeat(64)
  const meta = canon(a.metadata ?? {})
  const hash = hashRow(prevHash, { actor_type: a.actorType, actor_id: a.actorId, action: a.action, target: a.target ?? '' }, meta)
  await t.rows(
    `INSERT INTO audit_log(scope, actor_type, actor_id, actor_label, action, target, metadata, ip, prev_hash, hash)
     VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10)`,
    [a.scope, a.actorType, a.actorId, a.actorLabel, a.action, a.target ?? '', meta, a.ip ?? '', prevHash, hash],
  )
}

export const audit = (a: AuditInput): Promise<void> => tx((t) => auditTx(t, a))

export async function verifyAuditChain(scope: string): Promise<{ ok: boolean; rows: number; brokenAt?: number }> {
  const { rows } = await pool().query('SELECT id, actor_type, actor_id, action, target, metadata, prev_hash, hash FROM audit_log WHERE scope = $1 ORDER BY id', [scope])
  let prev = '0'.repeat(64)
  for (const r of rows) {
    const h = hashRow(prev, r, canon(r.metadata))
    if (r.prev_hash !== prev || r.hash !== h) return { ok: false, rows: rows.length, brokenAt: r.id }
    prev = r.hash
  }
  return { ok: true, rows: rows.length }
}

export interface AuditRow { id: number; scope: string; actor_type: string; actor_id: string; actor_label: string; action: string; target: string; metadata: Record<string, unknown>; ip: string; created_at: Date }

/** Newest first, keyset-paginated on id. `q` searches action, target and actor. */
export async function searchAudit(scope: string, o: { q?: string; before?: number; limit?: number } = {}): Promise<AuditRow[]> {
  const q = o.q?.trim() ? `%${o.q.trim().replace(/[\\%_]/g, '\\$&')}%` : null
  const { rows } = await pool().query(
    `SELECT id, scope, actor_type, actor_id, actor_label, action, target, metadata, ip, created_at FROM audit_log
      WHERE scope = $1 AND ($2::bigint IS NULL OR id < $2)
        AND ($3::text IS NULL OR action ILIKE $3 OR target ILIKE $3 OR actor_label ILIKE $3 OR metadata::text ILIKE $3)
      ORDER BY id DESC LIMIT $4`,
    [scope, o.before ?? null, q, Math.min(o.limit ?? 50, 500)],
  )
  return rows
}
