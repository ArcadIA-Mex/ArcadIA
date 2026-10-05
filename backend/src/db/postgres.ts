import { SQL } from 'bun'
import { env } from '../utils/env'

/** Only messages constructed by this module may be printed by the CLI. */
export class PostgresConfigurationError extends Error {}

/** Explicitly constructed: importing this module never connects or runs DDL. */
export function createPostgres(url = env('DATABASE_URL')): SQL {
  if (!url?.trim()) throw new PostgresConfigurationError('DATABASE_URL is required for PostgreSQL commands.')
  let parsed: URL
  try { parsed = new URL(url) } catch {
    throw new PostgresConfigurationError('DATABASE_URL must be a valid PostgreSQL URL.')
  }
  if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) {
    throw new PostgresConfigurationError('DATABASE_URL must use postgres:// or postgresql://.')
  }
  if (!parsed.hostname || !parsed.username || parsed.pathname.length <= 1 || parsed.hash) {
    throw new PostgresConfigurationError('DATABASE_URL must specify a host, user, and database, without a URL fragment.')
  }
  return new SQL(url, {
    adapter: 'postgres',
    max: 5,
    connectionTimeout: 10,
    idleTimeout: 20,
    bigint: true,
    connection: { application_name: 'arcadia', search_path: 'public' },
  })
}

/** Preserve API numbers without silently rounding PostgreSQL int8 values. */
export function normalizePostgresValue(value: unknown): unknown {
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new RangeError('PostgreSQL returned a non-finite number that cannot be represented in JSON.')
  }
  if (typeof value === 'bigint') {
    if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < BigInt(Number.MIN_SAFE_INTEGER)) {
      throw new RangeError('PostgreSQL integer exceeds the safe JSON number range.')
    }
    return Number(value)
  }
  if (Array.isArray(value)) return value.map(normalizePostgresValue)
  if (value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, normalizePostgresValue(item)]))
  }
  return value
}

/** New repositories use PostgreSQL SQL with $1 parameters, never interpolation.
 * SQL dialect rewrites belong in repositories, not a regex over arbitrary SQL.
 * Accepts a pool or a transaction-scoped client so multi-write flows stay atomic.
 */
export async function queryPostgres<T>(
  client: Pick<SQL, 'unsafe'>,
  statement: string,
  parameters: unknown[] = [],
): Promise<T[]> {
  const rows = await client.unsafe(statement, parameters)
  return Array.from(rows, normalizePostgresValue) as T[]
}
