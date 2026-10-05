import type { SQL } from 'bun'
import { AsyncLocalStorage } from 'node:async_hooks'
import { createPostgres, queryPostgres, PostgresConfigurationError } from './postgres'
import { loadMigrations, migrationStatus, MigrationError } from './migrations'
import { env } from '../utils/env'

// DATABASE_URL alone must never switch a running SQLite deployment.
const engine = env('DATABASE_ENGINE') ?? 'sqlite'
if (engine !== 'sqlite' && engine !== 'postgres') throw new Error('DATABASE_ENGINE must be sqlite or postgres.')
export const isPostgres = engine === 'postgres'
let pool: ReturnType<typeof createPostgres> | undefined
const transactionClient = new AsyncLocalStorage<Pick<SQL, 'unsafe'>>()
const sqliteTransaction = new AsyncLocalStorage<boolean>()
const sqlite = isPostgres ? undefined : (await import('./client')).db

/** Bind positional parameters only. SQL dialect choices remain explicit at call sites.
 * Quoted strings/identifiers and comments are never treated as placeholders.
 */
export function postgresParameters(sql: string): string {
  let result = '', index = 0, state = '', dollar = ''
  for (let i = 0; i < sql.length; i++) {
    const c = sql[i], next = sql[i + 1]
    if (state === 'line') { result += c; if (c === '\n') state = ''; continue }
    if (state === 'block') { result += c; if (c === '*' && next === '/') { result += next; i++; state = '' }; continue }
    if (state === 'dollar') {
      if (sql.startsWith(dollar, i)) { result += dollar; i += dollar.length - 1; state = '' }
      else result += c
      continue
    }
    if (state) { result += c; if (c === state) { if (next === state) { result += next; i++ } else state = '' }; continue }
    if (c === "'" || c === '"') { state = c; result += c }
    else if (c === '-' && next === '-') { state = 'line'; result += '--'; i++ }
    else if (c === '/' && next === '*') { state = 'block'; result += '/*'; i++ }
    else if (c === '$' && /^\$(?:[a-zA-Z_][a-zA-Z_0-9]*)?\$/.test(sql.slice(i))) {
      dollar = sql.slice(i).match(/^\$(?:[a-zA-Z_][a-zA-Z_0-9]*)?\$/)![0]
      state = 'dollar'; result += dollar; i += dollar.length - 1
    } else if (c === '?') result += `$${++index}`
    else result += c
  }
  return result
}

function postgres() { return transactionClient.getStore() ?? (pool ??= createPostgres()) }

/** Do not expose driver error details (which can contain values and credentials). */
export class DatabaseError extends Error {
  constructor(readonly sqlstate?: string) { super('Database operation failed.'); this.name = 'DatabaseError' }
}
async function rows(sql: string, params: any[]): Promise<any[]> {
  if (!isPostgres) {
    if (!sqliteTransaction.getStore()) await sqliteTransactionTail
    return sqlite!.query(sql).all(...params)
  }
  try { return await queryPostgres(postgres(), postgresParameters(sql), params) }
  catch (error: any) { throw new DatabaseError(/^[0-9A-Z]{5}$/.test(String(error?.errno)) ? error.errno : undefined) }
}
export const db = {
  query(sql: string) {
    return {
      all: (...params: any[]) => rows(sql, params),
      get: async (...params: any[]) => (await rows(sql, params))[0] ?? null,
    }
  },
  prepare(sql: string) { return { run: (...params: any[]) => db.run(sql, params) } },
  async run(sql: string, params: any[] = []): Promise<void> {
    if (!isPostgres) {
      if (!sqliteTransaction.getStore()) await sqliteTransactionTail
      sqlite!.run(sql, params); return
    }
    await rows(sql, params)
  },
  now: isPostgres ? '(floor(extract(epoch FROM statement_timestamp()))::bigint)' : 'unixepoch()',
  // Match the application's local calendar boundaries, independently of server timezone.
  day(column: string) { return isPostgres ? `to_char(to_timestamp(${column}) AT TIME ZONE '${calendarTimezone}', 'YYYY-MM-DD')` : `strftime('%Y-%m-%d', datetime(${column}, 'unixepoch', 'localtime'))` },
  hour(column: string) { return isPostgres ? `to_char(to_timestamp(${column}) AT TIME ZONE '${calendarTimezone}', 'HH24')` : `strftime('%H', datetime(${column}, 'unixepoch', 'localtime'))` },
}
const calendarTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone.replace(/'/g, "''")

export async function initializeDatabase(): Promise<void> {
  if (!isPostgres) { (await import('./client')).initDB(); return }
  try {
    const pending = (await migrationStatus(postgres() as ReturnType<typeof createPostgres>, await loadMigrations())).some(row => !row.applied)
    if (pending) throw new MigrationError('PostgreSQL migrations are pending. Run db:migrate explicitly before starting the API.')
  } catch (error: any) {
    if (error instanceof MigrationError || error instanceof PostgresConfigurationError) throw error
    throw new DatabaseError(/^[0-9A-Z]{5}$/.test(String(error?.errno)) ? error.errno : undefined)
  }
}

export async function withTransaction<T>(work: () => Promise<T>): Promise<T> {
  if (transactionClient.getStore() || sqliteTransaction.getStore()) return work()
  if (isPostgres) {
    const client = pool ??= createPostgres()
    try { return await client.begin(tx => transactionClient.run(tx, work)) as T }
    catch (error: any) {
      if (error?.code?.startsWith('ERR_POSTGRES')) throw new DatabaseError(/^[0-9A-Z]{5}$/.test(String(error.errno)) ? error.errno : undefined)
      throw error
    }
  }
  // Serialize SQLite transactions across awaits. PostgreSQL uses a dedicated connection.
  const prior = sqliteTransactionTail
  let release!: () => void
  sqliteTransactionTail = new Promise<void>(resolve => { release = resolve })
  await prior
  let begun = false
  try {
    sqlite!.run('BEGIN IMMEDIATE'); begun = true
    const result = await sqliteTransaction.run(true, work)
    sqlite!.run('COMMIT'); return result
  } catch (error) { if (begun) sqlite!.run('ROLLBACK'); throw error }
  finally { release() }
}
let sqliteTransactionTail = Promise.resolve()

export async function closeDatabase(): Promise<void> { await pool?.close({ timeout: 5 }); pool = undefined }

/** Serialize publication numbering within a transaction, without table-wide locks. */
export async function lockPublication(scope: string): Promise<void> {
  if (!transactionClient.getStore() && !sqliteTransaction.getStore()) throw new Error('Publication lock requires a transaction.')
  if (isPostgres) await db.query('SELECT pg_advisory_xact_lock(hashtextextended(?, 0))').get(scope)
}
