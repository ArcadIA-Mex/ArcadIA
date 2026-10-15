import { expect, test } from 'bun:test'
import { validateStagingTarget } from '../../src/scripts/setup-staging'
import { setupStaging, demoEmail } from '../../src/services/stagingSetup'
import { db } from '../../src/db/client'
import { resetAll } from '../helpers/fixtures'
import { verifyPassword } from '../../src/utils/crypto'

const config = { DATABASE_ENGINE: 'postgres', STAGING_SETUP: '1', DATABASE_URL: 'postgresql://demo:private@db.example/arcadia_staging', STAGING_EXPECT_HOST: 'db.example', STAGING_EXPECT_DATABASE: 'arcadia_staging', STAGING_DEMO_PASSWORD: 'private-demo-password' }

test('staging setup requires explicit destination assertions and rejects production', () => {
  expect(validateStagingTarget(config)).toEqual({ host: 'db.example', database: 'arcadia_staging' })
  for (const override of [
    { STAGING_SETUP: '' }, { DATABASE_ENGINE: 'sqlite' }, { STAGING_EXPECT_HOST: 'other.example' },
    { STAGING_EXPECT_DATABASE: 'other_staging' }, { STAGING_DEMO_PASSWORD: 'short' },
    { DATABASE_URL: 'postgresql://demo:private@db.example/arcadia_prod', STAGING_EXPECT_DATABASE: 'arcadia_prod' },
    { DATABASE_URL: 'postgresql://demo:private@db.example/arcadia_staging_prod', STAGING_EXPECT_DATABASE: 'arcadia_staging_prod' },
  ]) expect(() => validateStagingTarget({ ...config, ...override })).toThrow()
})

test('staging setup imports all grades and is repeatable without replacing passwords, work or curriculum', async () => {
  resetAll()
  const schoolCount = (db.query('SELECT COUNT(*) n FROM schools').get() as any).n
  await setupStaging('private-demo-password')
  expect((db.query('SELECT COUNT(*) n FROM schools').get() as any).n).toBe(schoolCount + 1)
  const accounts = db.query('SELECT * FROM users WHERE school_id = ?').all('arcadia-staging-demo') as any[]
  expect(accounts).toHaveLength(13)
  const admin = accounts.find(u => u.email === demoEmail('admin'))!
  expect(await verifyPassword('private-demo-password', admin.password_hash)).toBe(true)
  const toc = db.query('SELECT COUNT(*) n FROM toc_items').get() as any
  const chunks = db.query('SELECT grade, COUNT(*) n FROM pdf_chunks GROUP BY grade').all() as any[]
  expect(chunks).toHaveLength(6)
  expect(chunks.every(r => r.n > 3000)).toBe(true)
  db.run('INSERT INTO prompt_logs (id, user_id, school_id, agent, prompt) VALUES (?, ?, ?, ?, ?)', ['preserved-demo-prompt', admin.id, admin.school_id, 'explica', 'Keep this activity'])
  const firstChunk = (db.query('SELECT id FROM pdf_chunks LIMIT 1').get() as any).id
  db.run('UPDATE pdf_chunks SET unit_id = ?, discipline = ? WHERE id = ?', ['curated-unit', 'Curated discipline', firstChunk])
  await setupStaging('different-demo-password')
  expect((db.query('SELECT COUNT(*) n FROM users WHERE school_id = ?').get('arcadia-staging-demo') as any).n).toBe(13)
  expect((db.query('SELECT COUNT(*) n FROM classes WHERE school_id = ?').get('arcadia-staging-demo') as any).n).toBe(6)
  expect(db.query('SELECT unit_id, discipline FROM pdf_chunks WHERE id = ?').get(firstChunk)).toEqual({ unit_id: 'curated-unit', discipline: 'Curated discipline' })
  expect((db.query('SELECT COUNT(*) n FROM toc_items').get() as any).n).toBe(toc.n)
  expect(db.query('SELECT grade, COUNT(*) n FROM pdf_chunks GROUP BY grade').all()).toEqual(chunks)
  expect((db.query('SELECT password_hash FROM users WHERE id = ?').get(admin.id) as any).password_hash).toBe(admin.password_hash)
  expect(db.query('SELECT id FROM prompt_logs WHERE id = ?').get('preserved-demo-prompt')).not.toBeNull()
}, 60000)

test('account conflicts roll back the demo school rather than modifying unrelated users', async () => {
  resetAll()
  db.run('UPDATE users SET email = ? WHERE id = ?', [demoEmail('admin'), 'user-teacher1'])
  await expect(setupStaging('private-demo-password')).rejects.toThrow('conflicts')
  expect(db.query('SELECT id FROM schools WHERE id = ?').get('arcadia-staging-demo')).toBeNull()
})
