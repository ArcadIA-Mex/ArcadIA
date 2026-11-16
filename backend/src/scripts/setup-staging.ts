/** One-time staging initialization. Never run as a server startup command. */
export function validateStagingTarget(env: Record<string, string | undefined>) {
  const target = validateStagingDatabase(env)
  if ((env.STAGING_DEMO_PASSWORD ?? '').length < 12) throw new Error('Set STAGING_DEMO_PASSWORD to at least 12 characters.')
  return target
}

/** Destination checks shared by staging-only scripts: explicit opt-in, matching host and a staging database name. */
export function validateStagingDatabase(env: Record<string, string | undefined>) {
  if (env.DATABASE_ENGINE !== 'postgres' || env.STAGING_SETUP !== '1') throw new Error('Set DATABASE_ENGINE=postgres and STAGING_SETUP=1 explicitly.')
  let url: URL
  try { url = new URL(env.DATABASE_URL ?? '') } catch { throw new Error('Set DATABASE_URL to the staging PostgreSQL database.') }
  const database = decodeURIComponent(url.pathname.slice(1))
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.username || url.hash ||
      !env.STAGING_EXPECT_HOST || !env.STAGING_EXPECT_DATABASE || url.hostname !== env.STAGING_EXPECT_HOST || database !== env.STAGING_EXPECT_DATABASE ||
      !/(^|[_-])staging([_-]|$)/i.test(database) || /(^|[_-])prod(uction)?([_-]|$)/i.test(database)) {
    throw new Error('Expected host/database must match DATABASE_URL and the database name must identify staging, not production.')
  }
  return { host: url.hostname, database }
}

if (import.meta.main) {
  let close: (() => Promise<void>) | undefined
  try {
    if (process.argv.length !== 2) throw new Error('Usage: bun run setup:staging (configuration through environment variables).')
    const target = validateStagingTarget(process.env)
    const runtime = await import('../db/runtime')
    close = runtime.closeDatabase
    await runtime.initializeDatabase()
    const actual = await runtime.db.query('SELECT current_database() AS database').get() as any
    if (actual.database !== target.database) throw new Error('Connected database does not match staging assertion.')
    const { setupStaging } = await import('../services/stagingSetup')
    console.log(JSON.stringify({ target, ...await setupStaging(process.env.STAGING_DEMO_PASSWORD!) }, null, 2))
    console.log('Setup complete. Existing passwords were preserved. Remove STAGING_SETUP and STAGING_DEMO_PASSWORD from the service environment.')
  } catch {
    console.error('Staging setup failed. Check staging destination assertions, password, migrations and bundles. No credentials or driver details are printed.')
    process.exitCode = 1
  } finally { await close?.() }
}
