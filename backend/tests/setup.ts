/**
 * Test preload — runs before any test file is imported.
 *
 * Both values below are captured at module-evaluation time by the modules that
 * read them (`db/client.ts` opens the database on import, `utils/jwt.ts` encodes
 * the secret on import), so setting them here is the only way to influence them.
 * Registered via `[test] preload` in bunfig.toml.
 */
process.env.DATABASE_ENGINE = 'sqlite'
process.env.ARCADIA_DB_PATH = ':memory:'
process.env.JWT_SECRET = 'test-secret-do-not-use-outside-tests'

// Guarantee no test can reach a real provider even if a key is present in the
// environment. Tests install their own handler via setAIHandler().
delete process.env.OPENROUTER_API_KEY
delete process.env.OPENAI_API_KEY
