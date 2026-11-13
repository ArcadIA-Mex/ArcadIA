import { describe, expect, test } from 'bun:test'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createPostgres, normalizePostgresValue, queryPostgres } from '../../src/db/postgres'
import { applyMigrations, loadMigrations, migrationDirectory, migrationStatus } from '../../src/db/migrations'

async function runCLI(args: string[], databaseUrl: string) {
  const child = Bun.spawn({
    cmd: [process.execPath, 'run', 'src/scripts/postgres.ts', ...args],
    cwd: join(import.meta.dir, '../..'),
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdout: 'pipe', stderr: 'pipe',
  })
  const [exitCode, stdout, stderr] = await Promise.all([
    child.exited, new Response(child.stdout).text(), new Response(child.stderr).text(),
  ])
  return { exitCode, stdout, stderr }
}

describe('PostgreSQL boundary', () => {
  test('converts safe integers without changing text, nulls, or fractional scores', () => {
    expect(normalizePostgresValue({ timestamp: 1750000000n, score: 8.5, text: '123', missing: null,
      nested: [Number.MAX_SAFE_INTEGER, BigInt(Number.MIN_SAFE_INTEGER)] }))
      .toEqual({ timestamp: 1750000000, score: 8.5, text: '123', missing: null,
        nested: [Number.MAX_SAFE_INTEGER, Number.MIN_SAFE_INTEGER] })
    expect(() => normalizePostgresValue(9007199254740992n)).toThrow(RangeError)
    expect(() => normalizePostgresValue(-9007199254740992n)).toThrow(RangeError)
    for (const value of [Infinity, -Infinity, NaN]) {
      expect(() => normalizePostgresValue({ score: value })).toThrow(RangeError)
    }
    const date = new Date('2026-01-01T00:00:00Z')
    expect(normalizePostgresValue(date)).toBe(date)
  })

  test('rejects missing and non-PostgreSQL URLs without exposing credentials', () => {
    expect(() => createPostgres('')).toThrow('DATABASE_URL is required')
    expect(() => createPostgres('https://user:secret@example.com')).toThrow('must use postgres')
    expect(() => createPostgres('not a URL')).toThrow('valid PostgreSQL URL')
    expect(() => createPostgres('postgresql://localhost')).toThrow('host, user, and database')
    expect(() => createPostgres('postgresql://user:secret@localhost/db#fragment')).toThrow('URL fragment')
  })
})

test('CLI rejects invalid settings and unknown flags without leaking connection details', async () => {
  const secret = 'do-not-print-this-password'
  const bad = await runCLI(['check'], `https://user:${secret}@example.invalid/db`)
  expect(bad.exitCode).toBe(1)
  expect(bad.stderr).toContain('must use postgres')
  expect(bad.stderr).not.toContain(secret)
  expect(bad.stderr).not.toContain('example.invalid')
  const missing = await runCLI(['check'], '')
  expect(missing.exitCode).toBe(1)
  expect(missing.stderr).toContain('DATABASE_URL is required')
  // A guessed dry-run flag must not accidentally perform a real migration.
  const unknownFlag = await runCLI(['migrate', '--dry-run'], `postgresql://user:${secret}@example.invalid/db`)
  expect(unknownFlag.exitCode).toBe(1)
  expect(unknownFlag.stderr).toContain('Usage:')
  expect(unknownFlag.stderr).not.toContain(secret)
})

test('migration files must be ordered, uniquely numbered, paired, and nonempty', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'arcadia-migration-files-'))
  try {
    await expect(loadMigrations(dir)).rejects.toThrow('No PostgreSQL migrations')
    await writeFile(join(dir, '001_first.up.sql'), 'SELECT 1;')
    await expect(loadMigrations(dir)).rejects.toThrow('Missing down')
    await writeFile(join(dir, '001_first.down.sql'), 'SELECT 1;')
    await writeFile(join(dir, '002_second.up.sql'), 'SELECT 2;')
    await writeFile(join(dir, '002_second.down.sql'), 'SELECT 2;')
    const loaded = await loadMigrations(dir)
    expect(loaded.map(row => row.name)).toEqual(['001_first.up.sql', '002_second.up.sql'])
    await writeFile(join(dir, '002_second.up.sql'), 'SELECT 3;')
    expect((await loadMigrations(dir))[1].checksum).not.toBe(loaded[1].checksum)
    await writeFile(join(dir, '001_duplicate.up.sql'), 'SELECT 1;')
    await writeFile(join(dir, '001_duplicate.down.sql'), 'SELECT 1;')
    await expect(loadMigrations(dir)).rejects.toThrow('duplicate migration version')
    await rm(join(dir, '001_duplicate.up.sql'))
    await expect(loadMigrations(dir)).rejects.toThrow('Missing up')
    await rm(join(dir, '001_duplicate.down.sql'))
    await writeFile(join(dir, '002_second.up.sql'), '   ')
    await expect(loadMigrations(dir)).rejects.toThrow('Empty migration')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

// Intentionally never fall back to DATABASE_URL, even when Bun loads backend/.env.
const testUrl = process.env.ARCADIA_TEST_DATABASE_URL
test.skipIf(!testUrl)('compatibility schema, atomic migrations, history and PostgreSQL driver', async () => {
  const url = new URL(testUrl!)
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || !/^\/[a-z0-9_]+_test$/.test(url.pathname) || url.search || url.hash) {
    throw new Error('Integration tests require a local disposable database with a name ending in _test.')
  }
  const migrations = await loadMigrations()
  const client = createPostgres(testUrl!)
  let ownsSchema = false
  try {
    const [{ count }] = await client`SELECT count(*)::int AS count FROM pg_tables WHERE schemaname = 'public'`
    if (count !== 0) throw new Error('Integration tests require an empty public schema; refusing to change existing tables.')
    ownsSchema = true
    expect((await migrationStatus(client, migrations)).every(row => !row.applied)).toBe(true)
    const [{ ledger }] = await client`SELECT to_regclass('public.arcadia_schema_migrations') AS ledger`
    expect(ledger).toBeNull()
    expect((await runCLI(['check'], testUrl!)).exitCode).toBe(0)
    const cliPending = await runCLI(['status'], testUrl!)
    expect(cliPending.exitCode).toBe(0)
    expect(cliPending.stdout).toContain('pending 001_compatibility_schema.up.sql')
    const [afterReadOnly] = await client`SELECT count(*)::int AS count FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public'`
    expect(afterReadOnly.count).toBe(0)

    // Reject an unmanaged schema without touching its existing data or leaving a ledger.
    await client`CREATE TABLE public.review_sentinel (id text)`
    await client`INSERT INTO public.review_sentinel VALUES ('keep')`
    await expect(applyMigrations(client, migrations)).rejects.toThrow('refusing to adopt')
    expect(await queryPostgres(client, 'SELECT id FROM public.review_sentinel')).toEqual([{ id: 'keep' }])
    const [unmanaged] = await client`SELECT to_regclass('public.arcadia_schema_migrations') AS ledger`
    expect(unmanaged.ledger).toBeNull()
    await client`DROP TABLE public.review_sentinel`

    // Multi-statement SQL and ledger writes must both roll back on failure.
    const broken = [...migrations, { name: '004_broken.up.sql', checksum: 'test',
      sql: 'CREATE TABLE must_rollback (id text); SELECT * FROM nonexistent_migration_table;' }]
    await expect(applyMigrations(client, broken)).rejects.toThrow()
    const [afterFailure] = await client`SELECT count(*)::int AS count FROM pg_tables WHERE schemaname = 'public'`
    expect(afterFailure.count).toBe(0)

    // Failure of a later batch must preserve already-committed history and application rows.
    await applyMigrations(client, migrations.slice(0, 1))
    await client`INSERT INTO public.schools (id, name, code) VALUES ('preserved', 'Retained', 'R')`
    await expect(applyMigrations(client, broken)).rejects.toThrow()
    expect(await queryPostgres(client, 'SELECT id FROM public.schools')).toEqual([{ id: 'preserved' }])
    expect((await migrationStatus(client, migrations)).map(row => row.applied)).toEqual(migrations.map((_, i) => i === 0))
    const [rolledBack] = await client`SELECT to_regclass('public.idx_pdf_chunks_search') AS search_index,
      to_regclass('public.must_rollback') AS failed_table`
    expect(rolledBack).toMatchObject({ search_index: null, failed_table: null })

    // Concurrent invocations serialize and apply each migration exactly once.
    const results = await Promise.all([applyMigrations(client, migrations), applyMigrations(client, migrations)])
    expect(results.flat().sort()).toEqual(migrations.slice(1).map(migration => migration.name))
    expect(await applyMigrations(client, migrations)).toEqual([])
    expect((await migrationStatus(client, migrations)).every(row => row.applied)).toBe(true)
    await expect(applyMigrations(client, [{ ...migrations[0], checksum: 'changed' }, migrations[1]])).rejects.toThrow('history mismatch')
    await expect(migrationStatus(client, migrations.slice(1))).rejects.toThrow('history mismatch')

    // Compare every application column and declared FK to the real SQLite initializer.
    const { db, initDB } = await import('../../src/db/client')
    initDB()
    const tables = await client`SELECT tablename FROM pg_tables WHERE schemaname = 'public'
      AND tablename <> 'arcadia_schema_migrations' ORDER BY tablename`
    expect(tables).toHaveLength(30)
    for (const { tablename } of tables) {
      const sqlite = db.query(`PRAGMA table_info("${tablename}")`).all() as {
        name: string; type: string; notnull: number; pk: number; dflt_value: string | null
      }[]
      const pg = await client`SELECT column_name, data_type, is_nullable, column_default
        FROM information_schema.columns WHERE table_schema = 'public' AND table_name = ${tablename}
        ORDER BY ordinal_position`
      expect(pg.map((c: any) => c.column_name)).toEqual(sqlite.map(c => c.name))
      for (let i = 0; i < sqlite.length; i++) {
        const fractional = ['published_assignments.max_score', 'assignment_submissions.score',
          'assignment_submissions.ai_score', 'bulk_grading_sessions.max_score'].includes(`${tablename}.${sqlite[i].name}`)
        expect(pg[i].data_type).toBe(fractional ? 'double precision'
          : ({ TEXT: 'text', INTEGER: 'bigint', REAL: 'double precision' } as any)[sqlite[i].type])
        expect(pg[i].is_nullable).toBe(sqlite[i].notnull || sqlite[i].pk ? 'NO' : 'YES')
        const sourceDefault = sqlite[i].dflt_value
        if (sourceDefault === null) expect(pg[i].column_default).toBeNull()
        else if (sourceDefault.includes('unixepoch')) expect(pg[i].column_default).toContain('statement_timestamp()')
        else {
          const targetDefault = pg[i].column_default.replace(/::(?:text|bigint|double precision)/g, '')
          expect(fractional ? Number(targetDefault.replace(/'/g, '')) : targetDefault).toBe(fractional ? Number(sourceDefault) : sourceDefault)
        }
      }
      const sqliteFks = (db.query(`PRAGMA foreign_key_list("${tablename}")`).all() as any[])
        .map(fk => `${fk.from}:${fk.table}:${fk.to}:${fk.on_delete}`).sort()
      const pgFks = await client`SELECT a.attname AS col, target.relname AS target, b.attname AS target_col, c.confdeltype
        FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace JOIN pg_class target ON target.oid = c.confrelid
        JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = c.conkey[1]
        JOIN pg_attribute b ON b.attrelid = target.oid AND b.attnum = c.confkey[1]
        WHERE c.contype = 'f' AND n.nspname = 'public' AND t.relname = ${tablename}`
      expect(pgFks.map((fk: any) => `${fk.col}:${fk.target}:${fk.target_col}:${fk.confdeltype === 'c' ? 'CASCADE' : 'NO ACTION'}`).sort()).toEqual(sqliteFks)

      // Compare all primary/unique keys, including composite column order.
      const sqliteKeys = (db.query(`PRAGMA index_list("${tablename}")`).all() as any[])
        .filter(index => index.unique)
        .map(index => `${index.origin === 'pk' ? 'p' : 'u'}:${(db.query(`PRAGMA index_info("${index.name}")`).all() as any[]).map(col => col.name).join(',')}`).sort()
      const pgKeys = await client`SELECT c.contype, string_agg(a.attname, ',' ORDER BY k.ord) AS columns
        FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        CROSS JOIN LATERAL unnest(c.conkey) WITH ORDINALITY AS k(attnum, ord)
        JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = k.attnum
        WHERE n.nspname = 'public' AND t.relname = ${tablename} AND c.contype IN ('p', 'u')
        GROUP BY c.oid, c.contype`
      expect(pgKeys.map((key: any) => `${key.contype}:${key.columns}`).sort()).toEqual(sqliteKeys)
    }
    const indexes = await client`SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' AND indexname LIKE 'idx_%'`
    expect(indexes).toHaveLength(22)
    const sourceIndexes = db.query("SELECT name, sql FROM sqlite_schema WHERE type = 'index' AND name LIKE 'idx_%'").all() as { name: string; sql: string }[]
    // Partial indexes are written differently by each engine (IN vs = ANY (ARRAY[...])), so compare
    // the column list exactly and the predicate by its quoted values.
    const indexParts = (sql: string) => {
      const [columns, predicate = ''] = sql.slice(sql.indexOf('(')).split(/\swhere\s/i)
      return { columns: columns!.replace(/\s+/g, '').toLowerCase(), partial: predicate !== '',
        values: [...predicate.matchAll(/'([^']*)'/g)].map(match => match[1]).sort() }
    }
    for (const index of sourceIndexes) {
      const target = indexes.find((row: any) => row.indexname === index.name)
      expect(target && indexParts(target.indexdef)).toEqual(indexParts(index.sql))
    }

    // Verify every legacy CHECK expression directly on both engines, including valid NULLs.
    const checks = await client`SELECT t.relname AS table_name, pg_get_constraintdef(c.oid) AS definition
      FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid JOIN pg_namespace n ON n.oid = t.relnamespace
      WHERE n.nspname = 'public' AND c.contype = 'c'`
    expect(checks).toHaveLength(22)
    const checkCases: Record<string, { column: string; values: (string | number | null)[] }[]> = {
      feature_usage_events: [
        { column: 'role', values: ['docente', 'admin', 'invalid', null] },
        { column: 'feature', values: ['trends', 'assessment_creation', 'grading_review', 'grade_release', 'teaching_analysis', 'textbook_exercises', 'assistant', 'draft_review', 'lesson_plans', 'teacher_files', 'calendar', 'invalid', null] },
        { column: 'action', values: ['attempt', 'view', 'generated', 'created', 'released', 'refreshed', 'invalid', null] },
        { column: 'origin', values: ['ui', 'server', 'invalid', null] },
      ],
      users: [{ column: 'role', values: ['estudiante', 'docente', 'admin', 'invalid', null] },
        { column: 'grade', values: [6, 7, 8, 10, 11, 12, 9, 0, null] }],
      prompt_logs: [{ column: 'agent', values: ['explica', 'resumia', 'destaca', 'planifica', 'busca', 'invalid', null] }],
      assignment_submissions: [
        { column: 'status', values: ['pending', 'graded', 'invalid', null] },
        { column: 'extra_credit', values: [0, 12.5, 100, -0.1, 100.1, null] },
      ],
      bulk_grading_sessions: [{ column: 'status', values: ['pending', 'processing', 'completed', 'error', 'invalid', null] }],
      bulk_grading_documents: [{ column: 'status', values: ['pending', 'grading', 'graded', 'error', 'invalid', null] }],
      assessment_drafts: [
        { column: 'status', values: ['draft', 'published', 'discarded', 'invalid', null] },
        { column: 'origin', values: ['assistant', 'wizard', 'invalid', null] },
      ],
      assistant_turns: [{ column: 'role', values: ['docente', 'estudiante', 'admin', null] }],
      assistant_actions: [{ column: 'status', values: ['pending', 'processing', 'completed', 'failed', 'unavailable', 'invalid', null] }],
      lesson_plans: [{ column: 'minutes', values: [30, 50, 120, 29, 121, 0, null] }],
      user_files: [
        { column: 'owner_role', values: ['estudiante', 'docente', 'admin', 'invalid', null] },
        { column: 'status', values: ['processing', 'ready', 'failed', 'invalid', null] },
      ],
      student_study_items: [{ column: 'kind', values: ['practice_quiz', 'flashcards', 'study_plan', 'invalid', null] }],
    }
    for (const [table, cases] of Object.entries(checkCases)) {
      const source = (db.query('SELECT sql FROM sqlite_schema WHERE name = ?').get(table) as { sql: string }).sql
      for (const { column, values } of cases) {
        const sourceExpression = table === 'feature_usage_events' && column === 'role'
          ? "role = 'docente'"
          : column === 'extra_credit' || column === 'minutes'
          ? source.match(new RegExp(`CHECK\\s*\\((${column} >= \\d+ AND ${column} <= \\d+)\\)`, 'i'))![1]
          : source.match(new RegExp(`CHECK\\s*\\((${column} IN \\([^)]*\\)(?: OR ${column} IS NULL)?)\\)`, 'i'))![1]
        const definition = checks.find((row: any) => row.table_name === table && row.definition.includes(column))!.definition
        const expression = definition.replace(/^CHECK /, '')
        for (const value of values) {
          const sourceResult = (db.query(`SELECT ${sourceExpression} AS result FROM (SELECT ? AS ${column})`).get(value) as any).result
          const type = column === 'grade' || column === 'minutes' ? 'bigint' : column === 'extra_credit' ? 'double precision' : 'text'
          const [target] = await client.unsafe(`SELECT ${expression} AS result FROM (SELECT $1::${type} AS ${column}) AS candidate`, [value])
          expect(target.result).toBe(sourceResult === null ? null : Boolean(sourceResult))
        }
      }
    }

    await client`INSERT INTO schools (id, name, code) VALUES ('school', 'Escuela', 'S')`
    await client`INSERT INTO users (id, email, password_hash, nombre, apellido, role, school_id)
      VALUES ('u1', 'Case@example.com', 'hash', 'A', 'B', 'docente', 'school'),
             ('u2', 'case@example.com', 'hash', 'C', 'D', 'docente', 'school')`
    await expect(Promise.resolve(client`INSERT INTO users (id, email, password_hash, nombre, apellido, role, school_id)
      VALUES ('u3', 'Case@example.com', 'hash', 'A', 'B', 'docente', 'school')`)).rejects.toThrow()
    await client`INSERT INTO prompt_limits (id, school_id, grade) VALUES ('p1', 'school', NULL), ('p2', 'school', NULL)`
    const text = '{"raw":  "unchanged"}'
    const rows = await queryPostgres<{ n: number; text: string; missing: null }>(client,
      'SELECT 1750000000::bigint AS n, $1::text AS text, NULL::bigint AS missing', [text])
    expect(rows).toEqual([{ n: 1750000000, text, missing: null }])
    const hostileText = "'); DROP TABLE public.users; --"
    expect(await queryPostgres(client, 'SELECT $1::text AS text', [hostileText])).toEqual([{ text: hostileText }])
    expect(await queryPostgres(client, 'SELECT count(*)::int AS count FROM public.users')).toEqual([{ count: 2 }])
    await expect(queryPostgres(client, 'SELECT 9223372036854775807::bigint')).rejects.toThrow(RangeError)
    await expect(queryPostgres(client, "SELECT 'Infinity'::double precision")).rejects.toThrow(RangeError)
    await expect(client.begin(async tx => {
      await queryPostgres(tx, 'INSERT INTO public.schools (id, name, code) VALUES ($1, $2, $3)', ['rolledback', 'Test', 'X'])
      throw new Error('application failure')
    })).rejects.toThrow('application failure')
    expect(await queryPostgres(client, "SELECT id FROM public.schools WHERE id = 'rolledback'")).toEqual([])
    await client`INSERT INTO pdf_chunks (id, grade, subject, book_title, file_name, chunk_index, content)
      VALUES ('chunk', 6, 'Historia', 'Libro', 'libro.pdf', 0, 'La historia de México')`
    const matches = await client`SELECT id FROM pdf_chunks WHERE to_tsvector('spanish'::regconfig,
      content || ' ' || subject || ' ' || book_title) @@ plainto_tsquery('spanish', 'historia')`
    expect(matches.map((row: any) => row.id)).toEqual(['chunk'])

    // Reverse the completed test schema and verify the actual CLI can rebuild it.
    await client.begin(async tx => {
      for (const migration of [...migrations].reverse()) {
        const down = await readFile(join(migrationDirectory, migration.name.replace('.up.sql', '.down.sql')), 'utf8')
        await tx.unsafe(down).simple()
      }
      await tx`DROP TABLE public.arcadia_schema_migrations`
    })
    const cliApplied = await runCLI(['migrate'], testUrl!)
    expect(cliApplied.exitCode).toBe(0)
    expect(cliApplied.stdout).toContain('applied 001_compatibility_schema.up.sql')
    expect(cliApplied.stdout).toContain('applied 002_compatibility_indexes.up.sql')
    const cliNoop = await runCLI(['migrate'], testUrl!)
    expect(cliNoop.exitCode).toBe(0)
    expect(cliNoop.stdout).toContain('Database is up to date.')
  } finally {
    try {
      if (ownsSchema) {
        // Only reverse migrations recorded as applied, even after a partial run.
        const [exists] = await client`SELECT to_regclass('public.arcadia_schema_migrations') AS ledger`
        if (exists.ledger) {
          const applied = await client`SELECT name FROM public.arcadia_schema_migrations ORDER BY name DESC`
          for (const { name } of applied) {
            if (!migrations.some(migration => migration.name === name)) throw new Error('Unknown test migration; refusing cleanup.')
            const down = await readFile(join(migrationDirectory, name.replace('.up.sql', '.down.sql')), 'utf8')
            await client.begin(async tx => {
              await tx.unsafe(down).simple()
              await tx`DELETE FROM public.arcadia_schema_migrations WHERE name = ${name}`
            })
          }
          await client`DROP TABLE public.arcadia_schema_migrations`
        }
      }
    } finally {
      await client.close({ timeout: 5 })
    }
  }
}, 30000)
