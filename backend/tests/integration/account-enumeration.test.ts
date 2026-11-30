/**
 * Account enumeration: sign-in and registration must not reveal which emails
 * have accounts, neither in the answer nor in how long the answer takes.
 */
import { afterEach, beforeEach, expect, spyOn, test } from 'bun:test'
import { app } from '../../src/index'
import { db } from '../../src/db/client'
import { IDS, SCHOOL_ID, resetAll } from '../helpers/fixtures'
import { DUMMY_PASSWORD_HASH } from '../../src/utils/crypto'
import { asTeacher1, authed } from '../helpers/auth'
import { __setLogSink, type LogEntry } from '../../src/utils/logger'

let verify: ReturnType<typeof spyOn<typeof Bun.password, 'verify'>>
let entries: LogEntry[] = []
beforeEach(() => {
  resetAll()
  verify = spyOn(Bun.password, 'verify')
  process.env.LOG_LEVEL = 'debug'
  entries = []
  __setLogSink((e) => entries.push(e))
})
afterEach(() => {
  verify.mockRestore()
  __setLogSink(null)
  delete process.env.LOG_LEVEL
})

const IP = '10.2.0.1'
const post = (path: string, body: unknown) => app.request(path, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'x-forwarded-for': IP },
  body: JSON.stringify(body),
})

test('an unknown email, a disabled account and a wrong password each run one bcrypt check and get the same answer', async () => {
  db.run('UPDATE users SET is_active = 0 WHERE id = ?', [IDS.teacher2])
  const realHash = (db.query('SELECT password_hash FROM users WHERE id = ?').get(IDS.teacher1) as { password_hash: string }).password_hash
  const answers = []
  for (const [email, checkedAgainst] of [
    ['nobody@test.com', DUMMY_PASSWORD_HASH],
    ['teacher2@test.com', DUMMY_PASSWORD_HASH],
    ['teacher1@test.com', realHash],
  ] as const) {
    verify.mockClear()
    const res = await post('/api/auth/login', { email, password: 'wrong-password' })
    expect(verify.mock.calls.map((call) => [email, call[1]])).toEqual([[email, checkedAgainst]])
    answers.push([res.status, await res.json()])
  }
  expect(answers[0]).toEqual(answers[1])
  expect(answers[1]).toEqual(answers[2])
}, 30_000)

test('registering a taken email gets the same answer as a bad invite code, and the log keeps the reason', async () => {
  db.run(`INSERT INTO invite_codes (code, role, grade, group_name, school_id, created_by, expires_at) VALUES ('ARC-VALID001', 'estudiante', 7, 'A', ?, ?, unixepoch() + 3600)`, [SCHOOL_ID, IDS.admin])
  const register = (code: string, email: string) => post('/api/auth/register', { code, email, password: 'longenough123', nombre: 'A', apellido: 'B' })
  const taken = await register('ARC-VALID001', 'teacher1@test.com')
  const badCode = await register('NOT-A-CODE', 'free@test.com')
  expect([taken.status, await taken.json()]).toEqual([badCode.status, await badCode.json()])
  expect(taken.status).toBe(400)
  expect(entries.filter((e) => e.event === 'auth.register_failed').map((e) => e.reason)).toEqual(['email_taken', 'invalid_invite'])
  // The code wasn't used up, so its rightful owner can still register.
  expect((await register('ARC-VALID001', 'free@test.com')).status).toBe(201)
}, 30_000)

test('sign-in bodies over 8 KB are refused before the password is read', async () => {
  const huge = 'x'.repeat(9 * 1024)
  // Browsers always send Content-Length, which bodyLimit checks before reading anything.
  const send = (path: string, body: unknown, token?: string) => {
    const text = JSON.stringify(body)
    return app.request(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': String(text.length), 'x-forwarded-for': IP, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: text,
    })
  }
  expect((await send('/api/auth/login', { email: 'nobody@test.com', password: huge })).status).toBe(413)
  expect((await send('/api/auth/register', { code: 'X', email: 'a@test.com', password: huge, nombre: 'A', apellido: 'B' })).status).toBe(413)
  expect((await send('/api/auth/change-password', { currentPassword: huge, newPassword: 'longenough123' }, await asTeacher1())).status).toBe(413)
  expect(verify).not.toHaveBeenCalled()
})

test('change-password refuses an account deactivated after the auth check instead of crashing', async () => {
  const token = await asTeacher1()
  const { db: runtime } = await import('../../src/db/runtime')
  const original = runtime.query.bind(runtime)
  // Deactivate between the auth middleware's check and the handler's own read.
  const spy = spyOn(runtime, 'query').mockImplementation((sql: string) => {
    if (sql.startsWith('SELECT password_hash FROM users')) db.run('UPDATE users SET is_active = 0 WHERE id = ?', [IDS.teacher1])
    return original(sql)
  })
  try {
    const res = await app.request('/api/auth/change-password', authed(token, { method: 'POST', ip: IP, body: { currentPassword: 'whatever-1', newPassword: 'longenough123' } }))
    expect(res.status).toBe(401)
  } finally {
    spy.mockRestore()
  }
  expect(verify.mock.calls.map((call) => call[1])).toEqual([DUMMY_PASSWORD_HASH])
  expect(entries.filter((e) => e.event === 'auth.password_change_failed')).toEqual([
    expect.objectContaining({ reason: 'unknown_account', userId: IDS.teacher1 }),
  ])
}, 30_000)
