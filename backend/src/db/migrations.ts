import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { SQL } from 'bun'

export const migrationDirectory = join(import.meta.dir, '../../migrations')
export interface Migration { name: string; checksum: string; sql: string }
interface Applied { name: string; checksum: string }
export class MigrationError extends Error {}

export async function loadMigrations(directory = migrationDirectory): Promise<Migration[]> {
  const files = await readdir(directory)
  const names = files.filter(name => name.endsWith('.up.sql')).sort()
  if (!names.length) throw new MigrationError('No PostgreSQL migrations found.')
  for (const file of files.filter(name => name.endsWith('.sql'))) {
    if (!/^\d{3}_[a-z0-9_]+\.(up|down)\.sql$/.test(file)) {
      throw new MigrationError('Migration SQL filenames must use NNN_name.up.sql or NNN_name.down.sql.')
    }
    if (file.endsWith('.down.sql') && !files.includes(file.replace('.down.sql', '.up.sql'))) {
      throw new MigrationError(`Missing up migration for ${file}.`)
    }
  }
  const versions = new Set<string>()
  return Promise.all(names.map(async name => {
    const match = /^(\d{3})_[a-z0-9_]+\.up\.sql$/.exec(name)
    if (!match || versions.has(match[1])) throw new MigrationError(`Invalid or duplicate migration version: ${name}`)
    versions.add(match[1])
    const sql = await readFile(join(directory, name), 'utf8')
    const downName = name.replace('.up.sql', '.down.sql')
    if (!files.includes(downName)) throw new MigrationError(`Missing down migration for ${name}.`)
    const down = await readFile(join(directory, downName), 'utf8')
    if (!sql.trim() || !down.trim()) throw new MigrationError(`Empty migration: ${name}`)
    return { name, sql, checksum: createHash('sha256').update(sql).digest('hex') }
  }))
}

function validateHistory(migrations: Migration[], applied: Applied[]) {
  for (let i = 0; i < applied.length; i++) {
    if (migrations[i]?.name !== applied[i].name || migrations[i]?.checksum !== applied[i].checksum) {
      // Do not echo database-sourced names: they can contain arbitrary data.
      throw new MigrationError(`Migration history mismatch at position ${i + 1}; restore the original files before continuing.`)
    }
  }
}

export async function checkPostgres(client: SQL) {
  const [row] = await client`SELECT current_setting('server_version_num')::int AS version,
    current_database() AS database, current_user AS role`
  if (row.version < 150000) throw new MigrationError('PostgreSQL 15 or newer is required.')
  return row as { version: number; database: string; role: string }
}

/** Read-only: status never creates the migration ledger. */
export async function migrationStatus(client: SQL, migrations: Migration[]) {
  await checkPostgres(client)
  const [row] = await client`SELECT to_regclass('public.arcadia_schema_migrations') IS NOT NULL AS exists`
  const applied: Applied[] = row.exists
    ? await client`SELECT name, checksum FROM public.arcadia_schema_migrations ORDER BY name`
    : []
  validateHistory(migrations, applied)
  return migrations.map((migration, i) => ({ name: migration.name, applied: i < applied.length }))
}

/** Explicit, atomic batch; an advisory transaction lock serializes deploys.
 * A failure rolls back both schema changes and ledger entries. No startup hook.
 */
export async function applyMigrations(client: SQL, migrations: Migration[]): Promise<string[]> {
  await checkPostgres(client)
  return client.begin(async tx => {
    await tx`SET LOCAL lock_timeout = '15s'`
    await tx`SELECT pg_advisory_xact_lock(742391, 1)`
    const [history] = await tx`SELECT to_regclass('public.arcadia_schema_migrations') IS NOT NULL AS exists`
    if (!history.exists) {
      const [schema] = await tx`SELECT EXISTS (
        SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
      ) AS occupied`
      if (schema.occupied) {
        throw new MigrationError('Public schema is not empty and has no migration history; refusing to adopt existing objects.')
      }
    }
    await tx`CREATE TABLE IF NOT EXISTS public.arcadia_schema_migrations (
      name text PRIMARY KEY,
      checksum text NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`
    const applied: Applied[] = await tx`SELECT name, checksum FROM public.arcadia_schema_migrations ORDER BY name`
    validateHistory(migrations, applied)
    const pending = migrations.slice(applied.length)
    for (const migration of pending) {
      // Only checked-in SQL, never caller input. simple() permits multi-statement DDL.
      await tx.unsafe(migration.sql).simple()
      await tx`INSERT INTO public.arcadia_schema_migrations (name, checksum)
        VALUES (${migration.name}, ${migration.checksum})`
    }
    return pending.map(migration => migration.name)
  })
}
