import { createPostgres } from '../db/postgres'
import { ImportError, importSqliteSnapshot, openImportSnapshot, preflightSqliteSnapshot, verifySqliteSnapshot } from '../db/sqliteImport'
import { parseImportTarget, verifyImportTarget } from '../db/importTarget'

// Deliberately independent of the application's DATABASE_URL.
const [command, path, checksum, ...extra] = process.argv.slice(2)
let source: ReturnType<typeof openImportSnapshot> | undefined
let client: ReturnType<typeof createPostgres> | undefined
try {
  if (!['import', 'verify', 'preflight'].includes(command) || !path || !checksum) {
    throw new ImportError('Usage: bun run src/scripts/import-sqlite.ts import|verify|preflight SNAPSHOT SHA256 [--production --expect-host HOST --expect-database DATABASE --expect-role ROLE [--writes-paused]]')
  }
  const target = parseImportTarget(process.env.ARCADIA_IMPORT_DATABASE_URL ?? '', command, extra)
  source = openImportSnapshot(path, checksum)
  client = createPostgres(target.url)
  await verifyImportTarget(client, target)
  const tables = command === 'import'
    ? await importSqliteSnapshot(client, source)
    : command === 'preflight' ? await preflightSqliteSnapshot(client, source)
    : await verifySqliteSnapshot(client, source)
  console.log(JSON.stringify({ operation: command, verified: true, sourceSha256: checksum,
    destination: { host: target.host, database: target.database, role: target.role, production: target.production }, tables }, null, 2))
} catch (error) {
  console.error(error instanceof ImportError ? error.message : 'SQLite transfer failed. No driver details or record values are printed.')
  process.exitCode = 1
} finally {
  source?.close()
  try { await client?.close({ timeout: 5 }) }
  catch { console.error('Database connection cleanup failed.'); process.exitCode = 1 }
}
