import { test, expect } from 'bun:test'
import { createPostgres } from '../../src/db/postgres'
import { parseImportTarget, verifyImportTarget } from '../../src/db/importTarget'

const url = 'postgresql://operator:secret-value@database.example.com/arcadia?sslmode=verify-full'
const flags = ['--production', '--expect-host', 'database.example.com', '--expect-database', 'arcadia', '--expect-role', 'operator']

test('production import requires exact destination assertions and paused writers', () => {
  expect(() => parseImportTarget(url, 'import', [])).toThrow('only local')
  expect(() => parseImportTarget(url, 'import', flags)).toThrow('--writes-paused')
  const target = parseImportTarget(url, 'import', [...flags, '--writes-paused'])
  expect(target.database).toBe('arcadia')
  expect(target.production).toBe(true)
  expect(parseImportTarget(url, 'preflight', flags).host).toBe('database.example.com')
  expect(parseImportTarget(url, 'verify', flags).role).toBe('operator')
  for (const changed of [url.replace('database.example.com', 'wrong.example.com'),
    url.replace('/arcadia?', '/other?'), url.replace('operator:', 'other:')]) {
    expect(() => parseImportTarget(changed, 'verify', flags)).toThrow('matching')
  }
})

test('production rejects TLS downgrade and URL overrides without exposing credentials', () => {
  for (const changed of [url.replace('verify-full', 'require'), url.split('?')[0],
    url + '&sslmode=disable', url + '&host=localhost', url + '#fragment', 'invalid-secret-value']) {
    try {
      parseImportTarget(changed, 'verify', flags)
      throw new Error('Expected refusal')
    } catch (error) {
      expect((error as Error).message).not.toContain('secret-value')
      expect((error as Error).message).not.toBe('Expected refusal')
    }
  }
  const previous = process.env.NODE_TLS_REJECT_UNAUTHORIZED
  try {
    process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'
    expect(() => parseImportTarget(url, 'verify', flags)).toThrow('certificate verification')
  } finally {
    if (previous === undefined) delete process.env.NODE_TLS_REJECT_UNAUTHORIZED
    else process.env.NODE_TLS_REJECT_UNAUTHORIZED = previous
  }
})

test('local rehearsal remains restricted and malformed flags fail closed', () => {
  expect(parseImportTarget('postgres://tester:pass@127.0.0.1/arcadia_test', 'import', []).production).toBe(false)
  for (const raw of ['postgres://tester:pass@127.0.0.1/arcadia',
    'postgres://tester:pass@127.0.0.1/arcadia_test?host=external']) {
    expect(() => parseImportTarget(raw, 'verify', [])).toThrow('only local')
  }
  for (const args of [[...flags, '--production'], [...flags, '--unknown'], ['--expect-host']]) {
    expect(() => parseImportTarget(url, 'verify', args)).toThrow()
  }
})

test('server identity is checked before transfer', async () => {
  const target = parseImportTarget(url, 'verify', flags)
  // Only the read-only identity query is available to this test client.
  const client = (database: string, role: string) => ({ unsafe: async (query: string) => {
    expect(query).toBe('SELECT current_database() AS database, session_user AS role')
    return [{ database, role }]
  } }) as unknown as Parameters<typeof verifyImportTarget>[0]
  await verifyImportTarget(client('arcadia', 'operator'), target)
  await expect(verifyImportTarget(client('wrong', 'operator'), target)).rejects.toThrow('differs')
  await expect(verifyImportTarget(client('arcadia', 'wrong'), target)).rejects.toThrow('differs')
})

const testUrl = process.env.ARCADIA_TEST_DATABASE_URL
test.skipIf(!testUrl)('identity verification accepts a rotated login with a different effective role', async () => {
  const target = parseImportTarget(testUrl!, 'verify', [])
  const pg = createPostgres(target.url)
  try {
    await pg.begin(async tx => {
      await tx`SET LOCAL ROLE pg_read_all_data`
      const [identity] = await tx`SELECT session_user AS login, current_user AS active`
      expect(identity.login).toBe(target.role)
      expect(identity.active).not.toBe(target.role)
      await verifyImportTarget(tx, target)
      await expect(verifyImportTarget(tx, { ...target, role: 'wrong-login' })).rejects.toThrow('differs')
      await expect(verifyImportTarget(tx, { ...target, database: 'wrong-database' })).rejects.toThrow('differs')
    })
  } finally { await pg.close({ timeout: 5 }) }
})
