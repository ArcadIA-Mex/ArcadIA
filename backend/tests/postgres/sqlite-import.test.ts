import { test, expect } from 'bun:test'
import { Database } from 'bun:sqlite'
import { createHash } from 'node:crypto'
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createPostgres } from '../../src/db/postgres'
import { applyMigrations, loadMigrations, migrationDirectory } from '../../src/db/migrations'
import { importTables, importSqliteSnapshot, openImportSnapshot, preflightSqliteSnapshot, verifySqliteSnapshot } from '../../src/db/sqliteImport'

const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')

test('source checksum and read-only snapshot protect the original file', () => {
  const directory = mkdtempSync(join(tmpdir(), 'arcadia-import-test-'))
  const path = join(directory, 'source.db')
  const db = new Database(':memory:')
  db.run('CREATE TABLE sentinel (id INTEGER)')
  db.run('INSERT INTO sentinel VALUES (1)')
  const bytes = db.serialize()
  db.close()
  writeFileSync(path, bytes)
  try {
    expect(() => openImportSnapshot(path, '0'.repeat(64))).toThrow('checksum')
    const source = openImportSnapshot(path, sha(bytes))
    try {
      expect(() => source.run('DELETE FROM sentinel')).toThrow()
    } finally { source.close() }
    expect(sha(readFileSync(path))).toBe(sha(bytes))
    const walHeader = Buffer.from(bytes)
    walHeader[18] = walHeader[19] = 2
    writeFileSync(path, walHeader)
    const walSource = openImportSnapshot(path, sha(walHeader))
    expect(walSource.query('SELECT id FROM sentinel').get()).toEqual({ id: 1n })
    walSource.close()
    expect(sha(readFileSync(path))).toBe(sha(walHeader))
    writeFileSync(`${path}-wal`, 'not-a-standalone-snapshot')
    expect(() => openImportSnapshot(path, sha(walHeader))).toThrow('WAL')
  } finally { rmSync(directory, { recursive: true, force: true }) }
})

const testUrl = process.env.ARCADIA_TEST_DATABASE_URL
test.skipIf(!testUrl)('SQLite transfer preserves values, orders self references, and rolls back failures', async () => {
  const url = new URL(testUrl!)
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
      !/^\/[a-z0-9_]+_test$/.test(url.pathname) || url.search || url.hash) {
    throw new Error('A disposable local _test database is required.')
  }
  const pg = createPostgres(testUrl)
  const migrations = await loadMigrations()
  let ownsSchema = false
  let source: Database | undefined
  try {
    const [existing] = await pg`SELECT count(*)::int AS count FROM pg_class c
      JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public'`
    if (existing.count) throw new Error('Refusing to change a nonempty test schema.')
    ownsSchema = true
    await applyMigrations(pg, migrations)
    const { seedTestData, seedCurriculum, IDS, SCHOOL_ID } = await import('../helpers/fixtures')
    const { db } = await import('../../src/db/client')
    seedTestData()
    seedCurriculum()
    source = Database.deserialize(db.serialize(), { safeIntegers: true })
    // Force a self-reference whose parent arrives after the first insertion batch.
    for (let i = 0; i < 105; i++) {
      source.run(`INSERT INTO users(id,email,password_hash,nombre,apellido,role,school_id)
        VALUES (?,?,?,?,?,'estudiante',?)`, [`extra-${i}`, `extra-${i}@test.invalid`, 'disabled', 'Test', 'Only', SCHOOL_ID])
    }
    source.run('UPDATE users SET created_by=? WHERE id=?', ['extra-104', IDS.student1])
    source.run(`INSERT INTO prompt_limits(id,school_id,daily_limit,busca_daily_limit) VALUES (?,?,?,?)`, ['limits', SCHOOL_ID, 27, 7])
    source.run(`INSERT INTO schema_meta(key,value) VALUES (?,?)`, ['literal', 'JSON: {"spacing":  "kept"}\nUnicode: México; SQL: \'); DROP TABLE users; --'])
    source.run(`INSERT INTO bulk_grading_sessions(id,teacher_id,title,rubric,max_score)
      VALUES (?,?,?,?,?)`, ['fractional', IDS.teacher1, 'Test', 'Test rubric', 20.5])
    source.run(`INSERT INTO user_files(id,client_upload_id,user_id,school_id,owner_role,filename,mime_type,size_bytes,sha256,status,text_content,char_count)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, ['file', 'upload-0000000001', IDS.teacher1, SCHOOL_ID, 'docente', 'notas.txt', 'text/plain', 12, 'a'.repeat(64), 'ready', 'Notas: México', 13])
    source.run('INSERT INTO feature_usage_events VALUES (?, ?, ?, ?, ?, ?, ?)', [SCHOOL_ID, '11111111-1111-4111-8111-111111111111', 'docente', 'trends', 'view', 'ui', Math.floor(Date.now() / 1000)])
    source.run('CREATE TABLE unexpected (id TEXT)')
    await expect(importSqliteSnapshot(pg, source)).rejects.toThrow('table set')
    source.run('DROP TABLE unexpected')
    source.run('UPDATE prompt_limits SET daily_limit=2.5')
    await expect(importSqliteSnapshot(pg, source)).rejects.toThrow('Unrepresentable')
    source.run('UPDATE prompt_limits SET daily_limit=27')
    // The source allows an undeclared user self-reference; PostgreSQL must reject it atomically.
    source.run('PRAGMA foreign_keys=OFF')
    source.run('UPDATE users SET created_by=? WHERE id=?', ['missing-user', IDS.student1])
    await expect(importSqliteSnapshot(pg, source)).rejects.toThrow()
    for (const table of importTables) {
      const [row] = await pg.unsafe(`SELECT count(*)::int AS count FROM public."${table}"`)
      expect(row.count).toBe(0)
    }
    source.run('UPDATE users SET created_by=? WHERE id=?', ['extra-104', IDS.student1])
    const preflight = await preflightSqliteSnapshot(pg, source)
    expect(preflight).toHaveLength(29)
    for (const table of importTables) {
      const [row] = await pg.unsafe(`SELECT count(*)::int AS count FROM public."${table}"`)
      expect(row.count).toBe(0)
    }
    const imported = await importSqliteSnapshot(pg, source)
    expect(imported).toEqual(preflight)
    expect(imported).toHaveLength(29)
    const [fraction] = await pg`SELECT max_score FROM bulk_grading_sessions WHERE id='fractional'`
    expect(fraction.max_score).toBe(20.5)
    expect(await verifySqliteSnapshot(pg, source)).toEqual(imported)
    const [limits] = await pg`SELECT daily_limit, busca_daily_limit FROM prompt_limits WHERE id='limits'`
    expect(limits).toEqual({ daily_limit: 27n, busca_daily_limit: 7n })
    await expect(preflightSqliteSnapshot(pg, source)).rejects.toThrow('not empty')
    await expect(importSqliteSnapshot(pg, source)).rejects.toThrow('not empty')
    expect(await verifySqliteSnapshot(pg, source)).toEqual(imported)
    await pg`UPDATE schema_meta SET value='changed' WHERE key='literal'`
    await expect(verifySqliteSnapshot(pg, source)).rejects.toThrow('Verification mismatch')
  } finally {
    source?.close()
    try {
      if (ownsSchema) {
        await pg.unsafe(`TRUNCATE ${importTables.map(table => `public."${table}"`).join(",")} CASCADE`)
        for (const migration of [...migrations].reverse()) {
          await pg.unsafe(readFileSync(join(migrationDirectory, migration.name.replace('.up.sql', '.down.sql')), 'utf8')).simple()
        }
        await pg`DROP TABLE IF EXISTS public.arcadia_schema_migrations`
      }
    } finally { await pg.close({ timeout: 5 }) }
  }
}, 30000)
