/** Bounds on what a single client can make the server remember or log. */
import { afterEach, beforeEach, expect, test } from 'bun:test'
import { app } from '../../src/index'
import { __setLogSink, type LogEntry } from '../../src/utils/logger'

let entries: LogEntry[] = []
beforeEach(() => {
  entries = []
  process.env.LOG_LEVEL = 'debug'
  __setLogSink((e) => entries.push(e))
})
afterEach(() => {
  __setLogSink(null)
  delete process.env.LOG_LEVEL
})

test('a very long path is logged cut to 200 characters', async () => {
  await app.request(`/api/${'a'.repeat(5000)}`)
  const [access] = entries.filter((e) => e.event === 'http.request')
  expect(String(access.path)).toHaveLength(201)
  expect(String(access.path).endsWith('…')).toBe(true)
})

test('rejected origins are reported up to a cap, then once as suppressed', async () => {
  for (let i = 0; i < 105; i++) {
    await app.request('/health', { headers: { Origin: `https://scanner-${i}.example` } })
  }
  // Earlier suites may already have reported some origins; the cap still holds.
  expect(entries.filter((e) => e.event === 'cors.rejected').length).toBeLessThanOrEqual(100)
  expect(entries.filter((e) => e.event === 'cors.rejected_suppressed')).toHaveLength(1)
  await app.request('/health', { headers: { Origin: 'https://scanner-new.example' } })
  expect(entries.filter((e) => e.event === 'cors.rejected_suppressed')).toHaveLength(1)
})
