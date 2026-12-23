process.env.SECRET_KEY ??= 'test-secret-key-test-secret-key-0123456789'
process.env.ARGON_FAST = '1'
process.env.APP_URL ??= 'http://localhost:3000'
if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL to a scratch database before running the tests (see README)')
process.env.INTERNAL_JOB_TOKEN ??= 'test-job-token-test-job-token-0123456789'
