import { Database } from 'bun:sqlite'
import type { SQL } from 'bun'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { loadMigrations, migrationStatus } from './migrations'

// Dependency order; these are existing application tables, not search internals.
export const importTables = [
  'schools', 'users', 'invite_codes', 'sessions', 'google_oauth_transactions', 'pdf_chunks', 'prompt_logs',
  'prompt_limits', 'key_concepts', 'classes', 'class_notes', 'class_note_files',
  'toc_items', 'pedagogy_cache', 'published_quizzes', 'quiz_attempts',
  'published_assignments', 'assignment_submissions', 'assignment_files', 'bulk_grading_sessions',
  'bulk_grading_documents', 'schema_meta', 'chat_conversations', 'assessment_drafts',
  'assistant_turns', 'assistant_actions', 'lesson_plans', 'user_files',
  'feature_usage_events', 'student_study_items', 'hidden_records',
] as const

type Client = Pick<SQL, 'unsafe'>
type Row = Record<string, unknown>
interface Column { name: string; type: string; primary: boolean }
interface SourceTable { name: string; columns: Column[]; rows: Row[] }
export interface TableVerification { table: string; rows: number; sha256: string }
export class ImportError extends Error {}

const identifier = (name: string) => `"${name.replace(/"/g, '""')}"`
function requireValid(valid: unknown, message: string): asserts valid {
  if (!valid) throw new ImportError(message)
}

/** Only closed, standalone snapshots: never initialize or open the live SQLite client. */
export function openImportSnapshot(path: string, expectedSha256: string): Database {
  requireValid(/^[a-f0-9]{64}$/.test(expectedSha256), 'An exact SHA-256 checksum is required.')
  requireValid(!existsSync(`${path}-wal`) || statSync(`${path}-wal`).size === 0,
    'Source has a WAL file. Create a standalone SQLite backup first.')
  const bytes = readFileSync(path)
  requireValid(createHash('sha256').update(bytes).digest('hex') === expectedSha256,
    'Source checksum does not match; no data imported.')
  requireValid(bytes.subarray(0, 16).toString() === 'SQLite format 3\0', 'Invalid SQLite snapshot header.')
  // A completed .backup can retain WAL format flags without needing a WAL file.
  // SQLite documents this in-memory-only adjustment for sqlite3_deserialize:
  // https://sqlite.org/c3ref/deserialize.html . The source bytes on disk stay untouched.
  if (bytes[18] === 2 && bytes[19] === 2) bytes[18] = bytes[19] = 1
  const source = Database.deserialize(bytes, { readonly: true, safeIntegers: true })
  try {
    const integrity = source.query('PRAGMA integrity_check').values()
    requireValid(integrity.length === 1 && integrity[0][0] === 'ok', 'Source integrity check failed.')
    requireValid(source.query('PRAGMA foreign_key_check').all().length === 0,
      'Source has broken foreign-key references; resolve them before import.')
    return source
  } catch (error) {
    source.close()
    throw error
  }
}

async function readSource(client: Client, source: Database): Promise<SourceTable[]> {
  const sourceNames = (source.query("SELECT name FROM sqlite_schema WHERE type='table'").all() as { name: string }[])
    .map(row => row.name)
    .filter(name => !name.startsWith('sqlite_') && ![
      'pdf_chunks_fts', 'pdf_chunks_fts_data', 'pdf_chunks_fts_idx',
      'pdf_chunks_fts_content', 'pdf_chunks_fts_docsize', 'pdf_chunks_fts_config',
    ].includes(name))
  requireValid(JSON.stringify(sourceNames.sort()) === JSON.stringify([...importTables].sort()),
    'Source application table set differs; refusing to omit or invent tables.')
  const targetNames = await client.unsafe("SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename <> 'arcadia_schema_migrations'")
  requireValid(JSON.stringify(targetNames.map((row: { tablename: string }) => row.tablename).sort()) === JSON.stringify([...importTables].sort()),
    'Destination application table set differs from the migration contract.')

  const tables: SourceTable[] = []
  for (const name of importTables) {
    const columns = await client.unsafe(`SELECT column_name AS name, data_type AS type
      FROM information_schema.columns WHERE table_schema='public' AND table_name=$1
      ORDER BY ordinal_position`, [name]) as Column[]
    const sourceColumns = source.query(`PRAGMA table_info(${identifier(name)})`).all() as { name: string; pk: bigint }[]
    requireValid(JSON.stringify(sourceColumns.map(col => col.name).sort()) === JSON.stringify(columns.map(col => col.name).sort()),
      `Column mismatch in ${name}.`)
    for (const column of columns) column.primary = sourceColumns.some(col => col.name === column.name && col.pk > 0)
    requireValid(columns.filter(col => col.primary).length === (name === 'feature_usage_events' ? 2 : 1), `Unexpected primary key in ${name}.`)
    const rows = source.query(`SELECT * FROM ${identifier(name)}`).all() as Row[]
    for (const row of rows) {
      for (const column of columns) {
        const value = row[column.name]
        if (value === null) {
          requireValid(!column.primary, `Null primary key in ${name}.`)
          continue
        }
        const valid = column.type === 'text' ? typeof value === 'string' && !value.includes('\0')
          : column.type === 'bigint' ? typeof value === 'bigint'
          : column.type === 'double precision' ? (typeof value === 'number' && Number.isFinite(value)) ||
            (typeof value === 'bigint' && value >= BigInt(Number.MIN_SAFE_INTEGER) && value <= BigInt(Number.MAX_SAFE_INTEGER))
          : false
        requireValid(valid, `Unrepresentable value in ${name}.${column.name}; no coercion permitted.`)
      }
    }
    tables.push({ name, columns, rows })
  }
  return tables
}

function digest(table: SourceTable, rows: Row[]): string {
  const primary = table.columns.filter(column => column.primary).map(column => column.name)
  // Sort identically in JavaScript, independently of database collation.
  const ordered = [...rows].sort((a, b) => {
    for (const key of primary) {
      if (String(a[key]) < String(b[key])) return -1
      if (String(a[key]) > String(b[key])) return 1
    }
    return 0
  })
  const hash = createHash('sha256')
  for (const row of ordered) {
    const values = table.columns.map(column => {
      const value = row[column.name]
      return column.type === 'double precision' && typeof value === 'bigint' ? Number(value) : value
    })
    hash.update(JSON.stringify(values, (_, value) => typeof value === 'bigint' ? { integer: value.toString() } : value))
    hash.update('\n')
  }
  return hash.digest('hex')
}

async function verifyTables(client: Client, tables: SourceTable[]): Promise<TableVerification[]> {
  const report: TableVerification[] = []
  for (const table of tables) {
    const rows = await client.unsafe(`SELECT * FROM public.${identifier(table.name)}`) as Row[]
    const expected = digest(table, table.rows)
    requireValid(rows.length === table.rows.length && digest(table, rows) === expected,
      `Verification mismatch in ${table.name}; row counts or values differ.`)
    report.push({ table: table.name, rows: rows.length, sha256: expected })
  }
  return report
}

async function requireMigrations(client: SQL) {
  requireValid((await migrationStatus(client, await loadMigrations())).every(row => row.applied),
    'Apply the checked-in migrations explicitly before importing.')
}

async function requireEmptyDestination(client: Client): Promise<void> {
  for (const name of importTables) {
    const rows = await client.unsafe(`SELECT 1 FROM public.${identifier(name)} LIMIT 1`)
    requireValid(rows.length === 0, `Destination ${name} is not empty; refusing to overwrite data.`)
  }
}

/** Read-only readiness check. Import repeats checks under locks; this reserves nothing. */
export async function preflightSqliteSnapshot(client: SQL, source: Database): Promise<TableVerification[]> {
  await requireMigrations(client)
  return client.begin(async tx => {
    await tx`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`
    await requireEmptyDestination(tx)
    return (await readSource(tx, source)).map(table => ({
      table: table.name, rows: table.rows.length, sha256: digest(table, table.rows),
    }))
  }) as Promise<TableVerification[]>
}

/** No truncate, upsert, schema changes, or source repair. All inserts commit together. */
export async function importSqliteSnapshot(client: SQL, source: Database): Promise<TableVerification[]> {
  await requireMigrations(client)
  return client.begin(async tx => {
    await tx`SET LOCAL lock_timeout = '15s'`
    await tx`SELECT pg_advisory_xact_lock(742391, 2)`
    await tx.unsafe(`LOCK TABLE ${importTables.map(name => `public.${identifier(name)}`).join(', ')} IN ACCESS EXCLUSIVE MODE`)
    await requireEmptyDestination(tx)
    const tables = await readSource(tx, source)
    for (const table of tables) {
      const names = table.columns.map(col => col.name)
      for (let offset = 0; offset < table.rows.length; offset += 100) {
        const batch = table.rows.slice(offset, offset + 100)
        const params: unknown[] = []
        const values = batch.map(row => '(' + names.map(name => {
          // Self-referencing users may arrive in any order. Restore after all users exist.
          const value = row[name]
          const column = table.columns.find(column => column.name === name)!
          params.push(table.name === 'users' && name === 'created_by' ? null
            : column.type === 'double precision' && typeof value === 'bigint' ? Number(value) : value)
          return `$${params.length}`
        }).join(',') + ')')
        await tx.unsafe(`INSERT INTO public.${identifier(table.name)} (${names.map(identifier).join(',')}) VALUES ${values.join(',')}`, params)
      }
      if (table.name === 'users') {
        for (const row of table.rows.filter(row => row.created_by !== null)) {
          await tx.unsafe('UPDATE public.users SET created_by=$1 WHERE id=$2', [row.created_by, row.id])
        }
      }
    }
    return verifyTables(tx, tables)
  }) as Promise<TableVerification[]>
}

/** A stable, read-only destination snapshot; no verification query changes data. */
export async function verifySqliteSnapshot(client: SQL, source: Database): Promise<TableVerification[]> {
  await requireMigrations(client)
  return client.begin(async tx => {
    await tx`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY`
    return verifyTables(tx, await readSource(tx, source))
  }) as Promise<TableVerification[]>
}
