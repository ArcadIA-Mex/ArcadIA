import { createPostgres, PostgresConfigurationError } from '../db/postgres'
import { applyMigrations, checkPostgres, loadMigrations, migrationStatus, MigrationError } from '../db/migrations'

const command = process.argv[2]
if (!['check', 'status', 'migrate'].includes(command) || process.argv.length !== 3) {
  console.error('Usage: bun run src/scripts/postgres.ts check|status|migrate')
  process.exit(1)
}

function reportFailure(error: unknown) {
  // Driver errors can include bound data and connection details. Do not dump them.
  const code = (error as { code?: unknown } | null)?.code
  const safeCode = typeof code === 'string' && /^[A-Z0-9_]{1,64}$/.test(code) ? ` (${code})` : ''
  const reason = error instanceof PostgresConfigurationError || error instanceof MigrationError
    ? error.message
    : 'Check connection settings, connectivity, and migration SQL. Driver details are omitted to protect credentials.'
  console.error(`PostgreSQL ${command} failed${safeCode}. ${reason}`)
  process.exitCode = 1
}

let client: ReturnType<typeof createPostgres> | undefined
try {
  client = createPostgres()
  if (command === 'check') {
    const result = await checkPostgres(client)
    console.log(`PostgreSQL connection OK (server version ${result.version}).`)
  } else {
    const migrations = await loadMigrations()
    if (command === 'status') {
      for (const row of await migrationStatus(client, migrations)) {
        console.log(`${row.applied ? 'applied' : 'pending'} ${row.name}`)
      }
    } else {
      const applied = await applyMigrations(client, migrations)
      for (const name of applied) console.log(`applied ${name}`)
      console.log(applied.length ? 'Migrations committed.' : 'Database is up to date.')
    }
  }
} catch (error) {
  reportFailure(error)
} finally {
  try { await client?.close({ timeout: 5 }) } catch (error) { reportFailure(error) }
}
