import { hash, verify } from '@node-rs/argon2'

// Argon2id, m = 64 MiB, t = 3, p = 1 (SYSTEM_ARCH 9.6). ARGON_FAST=1 lowers the cost for the test suite only.
const fast = process.env.ARGON_FAST === '1'
const opts = { algorithm: 2, memoryCost: fast ? 4096 : 65536, timeCost: fast ? 1 : 3, parallelism: 1 } as const

export const hashPassword = (pw: string): Promise<string> => hash(pw, opts)
export async function checkPassword(hashStr: string, pw: string): Promise<boolean> {
  try {
    return await verify(hashStr, pw)
  } catch {
    return false
  }
}

// A local stand-in for the breached-password check (the production design calls the k-anonymity range API; this build
// makes no network calls). It rejects well-known passwords and trivially patterned ones.
const BREACHED = new Set(
  `password password1 password123 12345678 123456789 1234567890 qwertyui qwerty123 password123456 passwordpassword 123456789012 1234567890123 qwertyuiop12 qwertyuiopasdf iloveyou1234 administrator1 welcome12345 letmein123456 changeme1234 monkey123456 dragon123456 football12345 baseball12345 trustno1trustno1 abc123abc123 password1234 passw0rd1234 correcthorse1 000000000000 111111111111 aaaaaaaaaaaa 123123123123 spreadcraft12 admin1234567 superman1234 sunshine1234 princess1234 whatever1234`.split(/\s+/),
)

export function passwordProblem(pw: string): string | null {
  if (pw.length < 8) return 'Use at least 8 characters.'
  if (pw.length > 200) return 'Use at most 200 characters.'
  const lower = pw.toLowerCase()
  if (BREACHED.has(lower) || /^(.)\1+$/.test(pw) || /^(?:01234567|12345678|abcdefgh|qwertyui)/.test(lower)) {
    return 'That password appears in lists of breached passwords. Choose another.'
  }
  return null
}
