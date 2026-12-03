/**
 * Rate limits are keyed by client IP. A whole class shares one school IP, so
 * sign-in limits count only failures (per IP, and per IP for one email) and
 * each sensitive action has its own bucket.
 */
import { afterEach, beforeEach, expect, spyOn, test } from 'bun:test'
import { app } from '../../src/index'
import { db } from '../../src/db/client'
import { IDS, SCHOOL_ID, resetAll } from '../helpers/fixtures'
import { DUMMY_PASSWORD_HASH, hashPassword } from '../../src/utils/crypto'
import { asTeacher1, authed } from '../helpers/auth'

const KNOWN = 'Known-pass-123'
const mocks: { mockRestore(): void }[] = []
beforeEach(() => {
  resetAll()
  // These tests count requests, not passwords: real bcrypt (~200 ms a check) would
  // make them take seconds. Only KNOWN verifies. account-enumeration.test.ts runs it for real.
  mocks.push(spyOn(Bun.password, 'hash').mockResolvedValue(DUMMY_PASSWORD_HASH))
  mocks.push(spyOn(Bun.password, 'verify').mockImplementation(async (password) =>
    (typeof password === 'string' ? password : new TextDecoder().decode(password as Uint8Array)) === KNOWN))
})
afterEach(() => mocks.splice(0).forEach((mock) => mock.mockRestore()))

const post = (path: string, body: unknown, ip: string) => app.request(path, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'x-forwarded-for': ip },
  body: JSON.stringify(body),
})

test('one student mistyping does not lock the rest of the class out of sign-in', async () => {
  const ip = '198.51.100.1'
  db.run('UPDATE users SET password_hash = ? WHERE id = ?', [await hashPassword(KNOWN), IDS.teacher1])
  for (let i = 0; i < 12; i++) expect((await post('/api/auth/login', { email: 'teacher1@test.com', password: KNOWN }, ip)).status).toBe(200)
  for (let i = 0; i < 10; i++) expect((await post('/api/auth/login', { email: 'typo@test.com', password: 'x' }, ip)).status).toBe(401)
  const blocked = await post('/api/auth/login', { email: 'typo@test.com', password: 'x' }, ip)
  expect(blocked.status).toBe(429)
  expect(await blocked.json()).toMatchObject({ errorCode: 'rate_limited' })
  expect(Number(blocked.headers.get('Retry-After'))).toBeGreaterThan(0)
  expect((await post('/api/auth/login', { email: 'teacher1@test.com', password: KNOWN }, ip)).status).toBe(200)
}, 30_000)

test('registration has its own bucket, and successful registrations do not count', async () => {
  const ip = '198.51.100.2'
  for (let i = 0; i < 10; i++) await post('/api/auth/login', { email: 'new@test.com', password: 'x' }, ip)
  expect((await post('/api/auth/login', { email: 'new@test.com', password: 'x' }, ip)).status).toBe(429)
  // Separate scope: login failures for this email don't block registering it.
  const register = (email: string, code: string) => post('/api/auth/register', { code, email, password: 'longenough123', nombre: 'A', apellido: 'B' }, ip)
  for (let i = 0; i < 10; i++) {
    const code = `ARC-OK${String(i).padStart(4, '0')}`
    db.run(`INSERT INTO invite_codes (code, role, grade, group_name, school_id, created_by, expires_at) VALUES (?, 'estudiante', 7, 'A', ?, ?, unixepoch() + 3600)`, [code, SCHOOL_ID, IDS.admin])
    expect((await register(`signup${i}@test.com`, code)).status).toBe(201)
  }
  for (let i = 0; i < 10; i++) expect((await register('new@test.com', 'NOT-A-CODE')).status).toBe(400)
  expect((await register('new@test.com', 'NOT-A-CODE')).status).toBe(429)
  expect((await register('other@test.com', 'NOT-A-CODE')).status).toBe(400)
}, 30_000)

test('wrong current passwords on change-password are limited per IP for that user', async () => {
  const ip = '198.51.100.3'
  const token = await asTeacher1()
  const attempt = () => app.request('/api/auth/change-password', authed(token, { method: 'POST', ip, body: { currentPassword: 'wrong-guess', newPassword: 'longenough123' } }))
  for (let i = 0; i < 10; i++) expect((await attempt()).status).toBe(401)
  expect((await attempt()).status).toBe(429)
}, 30_000)

test('deletes are limited to 30 a minute per IP', async () => {
  const ip = '198.51.100.4'
  const token = await asTeacher1()
  const remove = () => app.request('/api/teacher/lessons/missing-lesson/hide', authed(token, { method: 'POST', ip }))
  for (let i = 0; i < 30; i++) expect((await remove()).status).toBe(404)
  expect((await remove()).status).toBe(429)
  // Reads from the same IP are unaffected.
  expect((await app.request('/api/teacher/classes', authed(token, { ip }))).status).toBe(200)
})

test('AI, upload and Google sign-in routes carry their limits', async () => {
  const token = await asTeacher1()
  const cases = [
    { name: 'ai', limit: 300, call: (ip: string) => app.request('/api/teacher/assignments/rubric/generate', authed(token, { method: 'POST', ip, body: {} })) },
    { name: 'upload', limit: 300, call: (ip: string) => app.request('/api/teacher/files', authed(token, { method: 'POST', ip, body: {} })) },
    { name: 'oauth', limit: 300, call: (ip: string) => app.request('/api/auth/google/start?response=json', { headers: { 'x-forwarded-for': ip } }) },
  ]
  for (const [index, { name, limit, call }] of cases.entries()) {
    const ip = `198.51.101.${index + 1}`
    for (let i = 0; i < limit; i++) expect([name, (await call(ip)).status]).not.toEqual([name, 429])
    expect([name, (await call(ip)).status]).toEqual([name, 429])
  }
}, 60_000)
