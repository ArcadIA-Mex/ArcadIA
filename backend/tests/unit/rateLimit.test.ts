import { afterEach, beforeEach, expect, test } from 'bun:test'
import { Hono } from 'hono'
import { __resetRateLimit, ipFailureRateLimit, ipRateLimit, warnIfProxyUntrusted } from '../../src/middleware/rateLimit'
import { __setLogSink, type LogEntry } from '../../src/utils/logger'

let entries: LogEntry[] = []
beforeEach(() => {
  __resetRateLimit()
  process.env.LOG_LEVEL = 'debug'
  entries = []
  __setLogSink((e) => entries.push(e))
})
afterEach(() => {
  __setLogSink(null)
  delete process.env.LOG_LEVEL
})

const from = (ip: string, who = '') => ({ method: 'POST', headers: { 'x-forwarded-for': ip, 'x-who': who } })
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
/** A failure limit of 3 per IP and 2 per identity (read from a test header). */
const failureLimit = () => ipFailureRateLimit({ scope: 'unit', limit: 3, windowMs: 60_000, identityLimit: 2, identity: (c) => c.req.header('x-who') || undefined })

test('a 429 has an error code and tells the client how long to wait', async () => {
  const app = new Hono().get('/', ipRateLimit(1, 60_000, 'unit'), (c) => c.text('ok'))
  expect((await app.request('/', { headers: { 'x-forwarded-for': '1.1.1.1' } })).status).toBe(200)
  const blocked = await app.request('/', { headers: { 'x-forwarded-for': '1.1.1.1' } })
  expect(blocked.status).toBe(429)
  expect(await blocked.json()).toMatchObject({ errorCode: 'rate_limited' })
  const wait = Number(blocked.headers.get('Retry-After'))
  expect(wait).toBeGreaterThan(0)
  expect(wait).toBeLessThanOrEqual(60)
  expect(entries.filter((e) => e.event === 'ratelimit.blocked')).toEqual([
    expect.objectContaining({ scope: 'unit', bucket: 'ip', ip: '1.1.1.1', limit: 1, retryAfterSeconds: wait }),
  ])
})

test('successes do not count toward a failure limit; client errors do', async () => {
  let status: 200 | 401 = 200
  const app = new Hono().post('/', failureLimit(), (c) => c.text('', status))
  for (let i = 0; i < 10; i++) expect((await app.request('/', from('2.2.2.2'))).status).toBe(200)
  status = 401
  for (let i = 0; i < 3; i++) expect((await app.request('/', from('2.2.2.2'))).status).toBe(401)
  expect((await app.request('/', from('2.2.2.2'))).status).toBe(429)
  // Another IP has its own bucket.
  expect((await app.request('/', from('3.3.3.3'))).status).toBe(401)
})

test('server errors do not count, so an outage does not lock a school out afterwards', async () => {
  let fail = true
  const app = new Hono().post('/', failureLimit(), (c) => {
    if (fail) throw new Error('database down')
    return c.text('ok')
  }).onError((_error, c) => c.text('', 500))
  for (let i = 0; i < 6; i++) expect((await app.request('/', from('4.4.4.4'))).status).toBe(500)
  fail = false
  expect((await app.request('/', from('4.4.4.4'))).status).toBe(200)
})

test('a class signing in at the same moment is not blocked, up to the in-progress cap', async () => {
  const app = new Hono().post('/', failureLimit(), async (c) => { await sleep(30); return c.text('ok') })
  const together = (n: number) => Promise.all(Array.from({ length: n }, async () => app.request('/', from('5.5.5.5'))))
  expect((await together(30)).map((r) => r.status)).toEqual(Array(30).fill(200))
  const burst = await together(35)
  expect(burst.filter((r) => r.status === 200)).toHaveLength(30)
  const blocked = burst.filter((r) => r.status === 429)
  expect(blocked).toHaveLength(5)
  expect(blocked[0].headers.get('Retry-After')).toBe('1')
  // The slots free as soon as the attempts finish.
  expect((await app.request('/', from('5.5.5.5'))).status).toBe(200)
})

test('one person failing locks out only their own email from that IP, never logged', async () => {
  const app = new Hono().post('/', failureLimit(), (c) => c.text('', 401))
  for (let i = 0; i < 2; i++) expect((await app.request('/', from('6.6.6.6', 'typo@school.mx'))).status).toBe(401)
  expect((await app.request('/', from('6.6.6.6', 'typo@school.mx'))).status).toBe(429)
  expect((await app.request('/', from('6.6.6.6', 'classmate@school.mx'))).status).toBe(401)
  expect((await app.request('/', from('7.7.7.7', 'typo@school.mx'))).status).toBe(401)
  expect(entries.filter((e) => e.event === 'ratelimit.blocked')).toEqual([
    expect.objectContaining({ scope: 'unit', bucket: 'ip_identity', ip: '6.6.6.6', limit: 2 }),
  ])
  expect(JSON.stringify(entries)).not.toContain('school.mx')
})

test('a deployed server without TRUST_PROXY warns at startup', () => {
  const saved = { NODE_ENV: process.env.NODE_ENV, TRUST_PROXY: process.env.TRUST_PROXY, RENDER_GIT_COMMIT: process.env.RENDER_GIT_COMMIT }
  const restore = (key: keyof typeof saved) => { if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key] }
  try {
    delete process.env.TRUST_PROXY
    process.env.NODE_ENV = 'production'
    warnIfProxyUntrusted()
    // Render sets RENDER_GIT_COMMIT but not necessarily NODE_ENV.
    process.env.NODE_ENV = 'development'
    process.env.RENDER_GIT_COMMIT = 'abc1234'
    warnIfProxyUntrusted()
    process.env.TRUST_PROXY = '1'
    warnIfProxyUntrusted()
    delete process.env.RENDER_GIT_COMMIT
    delete process.env.TRUST_PROXY
    warnIfProxyUntrusted()
    expect(entries.filter((e) => e.event === 'ratelimit.proxy_untrusted')).toHaveLength(2)
  } finally {
    restore('NODE_ENV'); restore('TRUST_PROXY'); restore('RENDER_GIT_COMMIT')
  }
})
