/** Adds the shared open@ test accounts to the staging demo school. Never run as a server startup command. */
import { validateStagingDatabase } from './setup-staging'

if (import.meta.main) {
  let close: (() => Promise<void>) | undefined
  try {
    if (process.argv.length !== 2) throw new Error('Usage: bun run seed:open (configuration through environment variables).')
    const target = validateStagingDatabase(process.env)
    const password = process.env.OPEN_ACCOUNTS_PASSWORD ?? ''
    if (password.length < 8) throw new Error('Set OPEN_ACCOUNTS_PASSWORD to at least 8 characters.')
    const runtime = await import('../db/runtime')
    close = runtime.closeDatabase
    await runtime.initializeDatabase()
    const actual = await runtime.db.query('SELECT current_database() AS database').get() as any
    if (actual.database !== target.database) throw new Error('Connected database does not match staging assertion.')
    const { seedOpenAccounts } = await import('../services/openAccounts')
    console.log(JSON.stringify({ target, ...await seedOpenAccounts(password) }, null, 2))
    console.log('Open accounts ready. Existing passwords were preserved. Remove OPEN_ACCOUNTS_PASSWORD and STAGING_SETUP from the service environment.')
  } catch (error) {
    // Only our own guard messages are printed; driver errors could carry connection details.
    const message = error instanceof Error ? error.message : ''
    const reason = /^(Usage|Set |Expected|Connected|Demo school|Open |The open)/.test(message) ? message : 'database error'
    console.error(`Open accounts seed failed: ${reason}. No credentials or connection details are printed.`)
    process.exitCode = 1
  } finally { await close?.() }
}
