/** Runs once when the server starts. In production a missing or short SECRET_KEY or INTERNAL_JOB_TOKEN stops the app here, not on the first request. */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.NEXT_PHASE !== 'phase-production-build') {
    const { env } = await import('./server/env')
    env()
  }
}
