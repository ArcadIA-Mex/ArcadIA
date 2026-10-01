import { createPostgres } from '../db/postgres'
import { ImportError, importSqliteSnapshot, openImportSnapshot, verifySqliteSnapshot } from '../db/sqliteImport'

// Deliberately independent of DATABASE_URL. Production cutover is a separate step.
const [command, path, checksum, ...extra] = process.argv.slice(2)
let source: ReturnType<typeof openImportSnapshot> | undefined
let client: ReturnType<typeof createPostgres> | undefined
try {
  if (!['import', 'verify'].includes(command) || !path || !checksum || extra.length) {
    throw new ImportError('Usage: bun run src/scripts/import-sqlite.ts import|verify SNAPSHOT SHA256')
  }
  let url: URL
  try { url = new URL(process.env.ARCADIA_IMPORT_DATABASE_URL ?? '') }
  catch { throw new ImportError('Set ARCADIA_IMPORT_DATABASE_URL to a disposable local PostgreSQL database.') }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) ||
      !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
      !/^\/[a-z0-9_]+_(test|rehearsal)$/.test(url.pathname) || url.search || url.hash) {
    throw new ImportError('Only local _test or _rehearsal databases without URL options are accepted.')
  }
  source = openImportSnapshot(path, checksum)
  client = createPostgres(url.toString())
  const tables = command === 'import'
    ? await importSqliteSnapshot(client, source)
    : await verifySqliteSnapshot(client, source)
  console.log(JSON.stringify({ operation: command, verified: true, sourceSha256: checksum, tables }, null, 2))
} catch (error) {
  console.error(error instanceof ImportError ? error.message : 'SQLite transfer failed. No driver details or record values are printed.')
  process.exitCode = 1
} finally {
  source?.close()
  try { await client?.close({ timeout: 5 }) }
  catch { console.error('Database connection cleanup failed.'); process.exitCode = 1 }
}
