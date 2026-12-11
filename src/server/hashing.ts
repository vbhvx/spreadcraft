import { createHash } from 'node:crypto'
import { canon } from '@/lib/canon'

/** SHA-256 over the canonical JSON of a parameter document. Equal parameters always hash equal. */
export const paramsHash = (params: unknown): string => createHash('sha256').update(canon(params)).digest('hex')

/** The natural dedupe key of a run: scenario parameters, strategy parameters, seed and engine version. */
export const inputHash = (scenario: unknown, strategy: unknown, seed: number, engine: string): string => paramsHash({ scenario, strategy, seed, engine })
