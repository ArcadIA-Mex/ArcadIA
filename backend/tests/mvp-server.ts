/** Disposable HTTP server for real-backend browser tests. Never opens retained data or calls an AI vendor. */
process.env.DATABASE_ENGINE = 'sqlite'
process.env.ARCADIA_DB_PATH = ':memory:'
process.env.JWT_SECRET = 'mvp-browser-tests-only-private-secret-2026'
process.env.NODE_ENV = 'test'
process.env.ALLOWED_ORIGINS = 'http://localhost:4311,http://127.0.0.1:4311'
delete process.env.OPENAI_API_KEY
delete process.env.OPENROUTER_API_KEY

const { resetAll, seedCurriculum } = await import('./helpers/fixtures')
const { installDefaultAI } = await import('./helpers/ai')
const { db, isInMemoryDB } = await import('../src/db/client')
const { hashPassword } = await import('../src/utils/crypto')
if (!isInMemoryDB) throw new Error('MVP browser tests require an in-memory database.')
resetAll()
seedCurriculum()
db.run('UPDATE users SET password_hash = ?', [await hashPassword('Test1234!')])
installDefaultAI()
const { app } = await import('../src/index')
Bun.serve({ hostname: '127.0.0.1', port: 3321, fetch: app.fetch })
