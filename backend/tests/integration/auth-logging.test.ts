/**
 * Auth and abuse signals: every failure says why, names the account by id
 * only, and never logs an email, password, invite code or provider token.
 */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { app } from '../../src/index'
import { db } from '../../src/db/client'
import { IDS, resetAll } from '../helpers/fixtures'
import { hashPassword } from '../../src/utils/crypto'
import { asTeacher1, asTeacher2, authed } from '../helpers/auth'
import { __setLogSink, type LogEntry } from '../../src/utils/logger'

let entries: LogEntry[] = []
const events = (name: string) => entries.filter((e) => e.event === name)
const json = (body: unknown, ip = `10.1.0.${Math.floor(Math.random() * 250) + 1}`) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'x-forwarded-for': ip },
  body: JSON.stringify(body),
})

beforeEach(() => {
  resetAll()
  process.env.LOG_LEVEL = 'debug'
  entries = []
  __setLogSink((e) => entries.push(e))
})
afterEach(() => {
  __setLogSink(null)
  delete process.env.LOG_LEVEL
})

describe('password login', () => {
  test('an unknown account and a wrong password are told apart, without the email', async () => {
    expect((await app.request('/api/auth/login', json({ email: 'nobody@test.com', password: 'x' }))).status).toBe(401)
    expect((await app.request('/api/auth/login', json({ email: 'teacher1@test.com', password: 'wrong-password' }))).status).toBe(401)
    expect(events('auth.login_failed')).toEqual([
      expect.objectContaining({ level: 'info', reason: 'unknown_account' }),
      expect.objectContaining({ level: 'info', reason: 'wrong_password', userId: IDS.teacher1 }),
    ])
    const all = JSON.stringify(entries)
    expect(all).not.toContain('@test.com')
    expect(all).not.toContain('wrong-password')
  })

  test('a successful login writes no auth failure line', async () => {
    // The fixture hash does not match TEST_PASSWORD, so set a known one.
    db.run('UPDATE users SET password_hash = ? WHERE id = ?', [await hashPassword('Known-pass-123'), IDS.teacher1])
    expect((await app.request('/api/auth/login', json({ email: 'teacher1@test.com', password: 'Known-pass-123' }))).status).toBe(200)
    expect(entries.filter((e) => e.event.startsWith('auth.'))).toEqual([])
  })

  test('a wrong current password on change-password is logged by user id', async () => {
    const res = await app.request('/api/auth/change-password', authed(await asTeacher1(), {
      method: 'POST', body: { currentPassword: 'nope-nope', newPassword: 'longenough123' },
    }))
    expect(res.status).toBe(401)
    expect(events('auth.password_change_failed')).toEqual([
      expect.objectContaining({ reason: 'wrong_current_password', userId: IDS.teacher1 }),
    ])
  })

  test('an invalid invite code is logged without the code', async () => {
    const res = await app.request('/api/auth/register', json({
      code: 'SECRETCODE1', email: 'new@test.com', password: 'longenough123', nombre: 'A', apellido: 'B',
    }))
    expect(res.status).toBe(400)
    expect(events('auth.register_failed')).toEqual([expect.objectContaining({ reason: 'invalid_invite' })])
    expect(JSON.stringify(entries)).not.toContain('SECRETCODE1')
  })
})

describe('rate limiting', () => {
  test('the first blocked request of a window is logged once, with the client ip and limit', async () => {
    const ip = '203.0.113.7'
    for (let i = 0; i < 10; i++) await app.request('/api/auth/login', json({ email: 'x', password: 'y' }, ip))
    for (let i = 0; i < 3; i++) expect((await app.request('/api/auth/login', json({ email: 'x', password: 'y' }, ip))).status).toBe(429)
    expect(events('ratelimit.blocked')).toEqual([
      expect.objectContaining({ level: 'warn', scope: 'login', bucket: 'ip_identity', ip, limit: 10, windowSeconds: 900 }),
    ])
    // Each 429 still gets its own access line.
    expect(events('http.request').filter((e) => e.status === 429)).toHaveLength(3)
  })

  test('feature usage is limited per ip, shared by every teacher behind it, and logged once with the ip', async () => {
    const ip = '203.0.113.20'
    const send = async (token: string) => app.request('/api/usage/events', authed(token, {
      method: 'POST', ip, body: { events: [{ id: crypto.randomUUID(), feature: 'trends', action: 'view' }] },
    }))
    const teacher1 = await asTeacher1()
    for (let i = 0; i < 600; i++) expect((await send(teacher1)).status).toBe(200)
    // Another account behind the same school IP shares the bucket.
    const teacher2 = await asTeacher2()
    for (let i = 0; i < 2; i++) expect((await send(teacher2)).status).toBe(429)
    expect(events('ratelimit.blocked')).toEqual([
      expect.objectContaining({ level: 'warn', scope: 'feature-usage', bucket: 'ip', ip, limit: 600, windowSeconds: 60 }),
    ])
    expect('userId' in events('ratelimit.blocked')[0]).toBe(false)
  })
})

describe('Google sign-in', () => {
  const originalFetch = globalThis.fetch
  const googleEnv = {
    GOOGLE_CLIENT_ID: 'client-id',
    GOOGLE_CLIENT_SECRET: 'client-secret',
    GOOGLE_REDIRECT_URI: 'https://api.example.test/api/auth/google/callback',
    GOOGLE_FRONTEND_ORIGIN: 'https://app.example.test',
  }
  beforeEach(() => Object.assign(process.env, googleEnv))
  afterEach(() => {
    globalThis.fetch = originalFetch
    for (const key of Object.keys(googleEnv)) delete process.env[key]
  })

  async function start() {
    const res = await app.request('/api/auth/google/start?returnTo=https%3A%2F%2Fapp.example.test%2Fingresar%2Fgoogle')
    const state = new URL(res.headers.get('location')!).searchParams.get('state')!
    const cookie = res.headers.get('set-cookie')!.split(';', 1)[0]!
    return (query = 'code=code') => app.request(`/api/auth/google/callback?state=${encodeURIComponent(state)}&${query}`, { headers: { Cookie: cookie } })
  }

  test('a provider token failure is an error with the provider status', async () => {
    const callback = await start()
    globalThis.fetch = (async () => new Response('{}', { status: 400 })) as unknown as typeof fetch
    expect((await callback()).headers.get('location')).toContain('oauth_error=oauth_exchange_failed')
    expect(events('auth.oauth_failed')).toEqual([expect.objectContaining({ level: 'error', code: 'oauth_exchange_failed', status: 400 })])
  })

  test('cancelling at Google is info; an identity mismatch is warn with the user id and no email', async () => {
    const cancel = await start()
    await cancel('error=access_denied')
    db.run('UPDATE users SET google_subject = ? WHERE id = ?', ['original-subject', IDS.teacher1])
    const mismatch = await start()
    globalThis.fetch = (async (input: string | URL) => {
      const url = String(input)
      if (url.includes('/token')) return new Response(JSON.stringify({ access_token: 'provider-token' }), { status: 200 })
      return new Response(JSON.stringify({ sub: 'other-subject', email: 'teacher1@test.com', email_verified: true, hd: 'test.com' }), { status: 200 })
    }) as unknown as typeof fetch
    await mismatch()
    expect(events('auth.oauth_failed').map((e) => [e.level, e.code, e.userId])).toEqual([
      ['info', 'oauth_denied', undefined],
      ['warn', 'oauth_identity_mismatch', IDS.teacher1],
    ])
    const all = JSON.stringify(entries)
    expect(all).not.toContain('teacher1@test.com')
    expect(all).not.toContain('provider-token')
  })

  test('a bad state is one user (warn); missing configuration is everyone (error)', async () => {
    await app.request('/api/auth/google/callback?state=forged.state&code=code')
    for (const key of Object.keys(googleEnv)) delete process.env[key]
    await app.request('/api/auth/google/callback?state=forged.state&code=code')
    expect(events('auth.oauth_failed').map((e) => [e.level, e.code, e.reason])).toEqual([
      ['warn', 'oauth_unavailable', 'invalid_state'],
      ['error', 'oauth_unavailable', undefined],
    ])
  })
})
