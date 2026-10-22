import { beforeEach, afterEach, expect, test } from 'bun:test'
import { app } from '../../src/index'
import { db } from '../../src/db/client'
import { IDS, resetAll } from '../helpers/fixtures'

const originalFetch = globalThis.fetch
const googleEnv = {
  GOOGLE_CLIENT_ID: 'client-id',
  GOOGLE_CLIENT_SECRET: 'client-secret',
  GOOGLE_REDIRECT_URI: 'https://api.example.test/api/auth/google/callback',
  GOOGLE_FRONTEND_ORIGIN: 'https://app.example.test',
}

beforeEach(() => {
  resetAll()
  Object.assign(process.env, googleEnv)
})

afterEach(() => {
  globalThis.fetch = originalFetch
  for (const key of Object.keys(googleEnv)) delete process.env[key]
})

async function start() {
  const response = await app.request('/api/auth/google/start?returnTo=https%3A%2F%2Fapp.example.test%2Fingresar%2Fgoogle%3Ftx%3Dbrowser-tx')
  expect(response.status).toBe(302)
  const location = new URL(response.headers.get('location')!)
  const cookie = response.headers.get('set-cookie')!.split(';', 1)[0]!
  return { state: location.searchParams.get('state')!, cookie }
}

test('Google start can report its availability without returning a raw redirect', async () => {
  const response = await app.request('/api/auth/google/start?response=json&returnTo=https%3A%2F%2Fapp.example.test%2Fingresar%2Fgoogle%3Ftx%3Dbrowser-tx')
  expect(response.status).toBe(200)
  const body = await response.json() as { url?: string }
  expect(body.url).toMatch(/^https:\/\/accounts\.google\.com\/o\/oauth2\/v2\/auth\?/)
  expect(response.headers.get('set-cookie')).toContain('arcadia_google_oauth=')
})

test('Google start reports disabled configuration as a handled JSON error', async () => {
  delete process.env.GOOGLE_CLIENT_ID
  const response = await app.request('/api/auth/google/start?response=json')
  expect(response.status).toBe(503)
  expect(await response.json()).toEqual({ error: 'Google OAuth no está configurado.' })
})

function providerFetch(subject = 'google-subject-1', hostedDomain: string | null = 'test.com') {
  globalThis.fetch = (async (input: string | URL) => {
    const url = String(input)
    if (url.includes('oauth2.googleapis.com/token')) return new Response(JSON.stringify({ access_token: 'provider-token' }), { status: 200 })
    if (url.includes('openidconnect.googleapis.com/v1/userinfo')) return new Response(JSON.stringify({ sub: subject, email: 'teacher1@test.com', email_verified: true, hd: hostedDomain }), { status: 200 })
    return originalFetch(input)
  }) as typeof fetch
}

function providerFetchByCode(subjects: Record<string, string>) {
  globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
    const url = String(input)
    if (url.includes('oauth2.googleapis.com/token')) return new Response(JSON.stringify({ access_token: String((init?.body as URLSearchParams)?.get('code')) }), { status: 200 })
    if (url.includes('openidconnect.googleapis.com/v1/userinfo')) {
      const headers = init?.headers as Record<string, string> | undefined
      const accessToken = headers?.Authorization?.replace(/^Bearer\s+/, '') ?? ''
      const subject = subjects[accessToken] ?? 'unknown-subject'
      return new Response(JSON.stringify({ sub: subject, email: 'teacher1@test.com', email_verified: true, hd: 'test.com' }), { status: 200 })
    }
    return originalFetch(input)
  }) as typeof fetch
}

test('Google callback requires the initiating browser transaction and consumes it once', async () => {
  const { state, cookie } = await start()
  const missingCookie = await app.request(`/api/auth/google/callback?state=${encodeURIComponent(state)}&code=code`)
  expect(missingCookie.status).toBe(302)
  expect(missingCookie.headers.get('location')).toContain('oauth_error=oauth_state_mismatch')

  providerFetch()
  const callback = await app.request(`/api/auth/google/callback?state=${encodeURIComponent(state)}&code=code`, { headers: { Cookie: cookie } })
  expect(callback.status).toBe(302)
  expect(callback.headers.get('location')).toContain('#token=')
  expect((db.query('SELECT google_subject FROM users WHERE id = ?').get(IDS.teacher1) as any).google_subject).toBe('google-subject-1')

  const replay = await app.request(`/api/auth/google/callback?state=${encodeURIComponent(state)}&code=code`, { headers: { Cookie: cookie } })
  expect(replay.status).toBe(302)
  expect(replay.headers.get('location')).toContain('oauth_error=oauth_state_replayed')
})

test('Google callback rejects a different subject for an already-linked account', async () => {
  db.run('UPDATE users SET google_subject = ? WHERE id = ?', ['original-subject', IDS.teacher1])
  const { state, cookie } = await start()
  providerFetch('replacement-subject')
  const callback = await app.request(`/api/auth/google/callback?state=${encodeURIComponent(state)}&code=code`, { headers: { Cookie: cookie } })
  expect(callback.status).toBe(302)
  expect(callback.headers.get('location')).toContain('oauth_error=oauth_identity_mismatch')
  expect((db.query('SELECT google_subject FROM users WHERE id = ?').get(IDS.teacher1) as any).google_subject).toBe('original-subject')
})

test('Google callback does not auto-link a non-Gmail account without a Workspace domain', async () => {
  const { state, cookie } = await start()
  providerFetch('untrusted-subject', null)
  const callback = await app.request(`/api/auth/google/callback?state=${encodeURIComponent(state)}&code=code`, { headers: { Cookie: cookie } })
  expect(callback.status).toBe(302)
  expect(callback.headers.get('location')).toContain('oauth_error=oauth_link_requires_password')
  expect((db.query('SELECT google_subject FROM users WHERE id = ?').get(IDS.teacher1) as any).google_subject).toBeNull()
})

test('Google callback consumes a transaction exactly once under concurrent callbacks', async () => {
  const { state, cookie } = await start()
  providerFetch()
  const callbackUrl = `/api/auth/google/callback?state=${encodeURIComponent(state)}&code=code`
  const [first, second] = await Promise.all([
    app.request(callbackUrl, { headers: { Cookie: cookie } }),
    app.request(callbackUrl, { headers: { Cookie: cookie } }),
  ])
  const locations = [first.headers.get('location')!, second.headers.get('location')!]
  expect([first.status, second.status]).toEqual([302, 302])
  expect(locations.filter(location => location.includes('#token=')).length).toBe(1)
  expect(locations.filter(location => location.includes('oauth_error=oauth_state_replayed')).length).toBe(1)
})

test('Google callback conditionally claims an unlinked account under concurrent subjects', async () => {
  const first = await start()
  const second = await start()
  providerFetchByCode({ 'code-a': 'subject-a', 'code-b': 'subject-b' })
  const [firstResponse, secondResponse] = await Promise.all([
    app.request(`/api/auth/google/callback?state=${encodeURIComponent(first.state)}&code=code-a`, { headers: { Cookie: first.cookie } }),
    app.request(`/api/auth/google/callback?state=${encodeURIComponent(second.state)}&code=code-b`, { headers: { Cookie: second.cookie } }),
  ])
  const locations = [firstResponse.headers.get('location')!, secondResponse.headers.get('location')!]
  expect(locations.filter(location => location.includes('#token=')).length).toBe(1)
  expect(locations.filter(location => location.includes('oauth_error=oauth_identity_mismatch')).length).toBe(1)
  expect(['subject-a', 'subject-b']).toContain((db.query('SELECT google_subject FROM users WHERE id = ?').get(IDS.teacher1) as any).google_subject)
})
