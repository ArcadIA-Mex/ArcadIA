import { expect, test } from 'bun:test'
import { validateStagingDatabase } from '../../src/scripts/setup-staging'
import { setupStaging } from '../../src/services/stagingSetup'
import { seedOpenAccounts, OPEN_ACCOUNTS } from '../../src/services/openAccounts'
import { db } from '../../src/db/client'
import { resetAll } from '../helpers/fixtures'
import { verifyPassword } from '../../src/utils/crypto'

const config = { DATABASE_ENGINE: 'postgres', STAGING_SETUP: '1', DATABASE_URL: 'postgresql://demo:private@db.example/arcadia_staging', STAGING_EXPECT_HOST: 'db.example', STAGING_EXPECT_DATABASE: 'arcadia_staging' }

test('open accounts seed uses the staging destination checks without the demo password', () => {
  expect(validateStagingDatabase(config)).toEqual({ host: 'db.example', database: 'arcadia_staging' })
  expect(() => validateStagingDatabase({ ...config, STAGING_SETUP: '' })).toThrow()
  expect(() => validateStagingDatabase({ ...config, DATABASE_URL: 'postgresql://demo:private@db.example/arcadia_prod', STAGING_EXPECT_DATABASE: 'arcadia_prod' })).toThrow()
})

test('open accounts need the demo school first', async () => {
  resetAll()
  await expect(seedOpenAccounts('Test1234@')).rejects.toThrow('setup:staging')
})

test('open accounts are created once in grade 7 group A, with a class for the teacher', async () => {
  resetAll()
  await setupStaging('private-demo-password')
  const first = await seedOpenAccounts('Test1234@')
  expect(first.created).toEqual(['open@admin.com', 'open@teacher.com', 'open@student.com'])
  for (const account of OPEN_ACCOUNTS) {
    const user = db.query('SELECT * FROM users WHERE email = ?').get(account.email) as any
    expect(user).toMatchObject({ role: account.role, grade: account.grade, group_name: account.grade ? 'A' : null, school_id: 'arcadia-staging-demo' })
    expect(await verifyPassword('Test1234@', user.password_hash)).toBe(true)
  }
  expect(db.query('SELECT teacher_id, grade, group_name FROM classes WHERE id = ?').get(first.classId))
    .toEqual({ teacher_id: OPEN_ACCOUNTS[1].id, grade: 7, group_name: 'A' })
  const again = await seedOpenAccounts('a-different-password')
  expect(again.created).toEqual([])
  const admin = db.query('SELECT password_hash FROM users WHERE email = ?').get('open@admin.com') as any
  expect(await verifyPassword('Test1234@', admin.password_hash)).toBe(true)
}, 60000)

test('an email already used by someone else aborts without creating any open account', async () => {
  resetAll()
  await setupStaging('private-demo-password')
  db.run('UPDATE users SET email = ? WHERE id = ?', ['open@student.com', 'user-teacher1'])
  await expect(seedOpenAccounts('Test1234@')).rejects.toThrow('conflicts')
  expect(db.query('SELECT id FROM users WHERE email IN (?, ?)').all('open@admin.com', 'open@teacher.com')).toEqual([])
}, 60000)
