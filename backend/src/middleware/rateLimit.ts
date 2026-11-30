import type { Context, MiddlewareHandler } from 'hono'
import { env } from '../utils/env'
import { log } from '../utils/logger'

interface RateLimitEntry {
  count: number
  resetAt: number
  /** Set once the block is logged, so a client hammering the limit writes one line per window. */
  reported?: boolean
}

const MINUTE = 60 * 1000

const store = new Map<string, RateLimitEntry>()
/** Sign-in attempts still running, per scope and IP. Never windowed: each one is released when it finishes. */
const inFlight = new Map<string, number>()

/** The current window for `key`, started fresh when the last one has expired. */
function entryFor(key: string, windowMs: number): RateLimitEntry {
  const now = Date.now()
  let entry = store.get(key)
  if (!entry || now > entry.resetAt) {
    entry = { count: 0, resetAt: now + windowMs }
    store.set(key, entry)
  }
  return entry
}

// Clean up old entries every 5 minutes. Unref'd so this timer alone never
// keeps the process alive — otherwise `bun test` hangs after the last test.
const cleanupTimer = setInterval(() => {
  const now = Date.now()
  for (const [key, entry] of store) {
    if (now > entry.resetAt) store.delete(key)
  }
}, 5 * 60 * 1000)
cleanupTimer.unref?.()

/**
 * Clear all counters. Test-only: `app.request()` sends no IP headers, so every
 * request shares the `ip:unknown` bucket and suites would trip the global
 * limit (or a sign-in limit) partway through.
 */
export function __resetRateLimit(): void {
  store.clear()
  inFlight.clear()
}

function trustsProxy(): boolean {
  return env('TRUST_PROXY') === '1' || env('NODE_ENV') === 'test'
}

/**
 * The caller's IP. Forwarded headers are caller-controlled unless the deployment
 * sits behind a proxy that overwrites them (TRUST_PROXY=1); otherwise the socket IP.
 */
export function clientIp(c: Context): string {
  const forwarded = c.req.header('x-forwarded-for')?.split(',').at(-1)?.trim() || c.req.header('x-real-ip')
  const peer = c.env?.requestIP?.(c.req.raw)?.address
  return (trustsProxy() ? forwarded : undefined) || peer || 'unknown'
}

/**
 * Without TRUST_PROXY behind Render's proxy, every client shares the proxy's IP
 * and so one bucket: a single busy school would rate-limit everyone. Render sets
 * RENDER_GIT_COMMIT on every deploy; NODE_ENV=production covers other hosts. Startup only.
 */
export function warnIfProxyUntrusted(): void {
  const deployed = env('NODE_ENV') === 'production' || !!env('RENDER_GIT_COMMIT')
  if (deployed && env('TRUST_PROXY') !== '1') {
    log.warn('ratelimit.proxy_untrusted', { hint: 'Set TRUST_PROXY=1 behind a proxy that overwrites X-Forwarded-For' })
  }
}

interface Rejection {
  scope: string
  /** Which counter tripped: every request, failures, failures for one email or user, or attempts in progress. */
  bucket: 'ip' | 'ip_failures' | 'ip_identity' | 'in_flight'
  ip: string
  limit: number
  windowMs: number
  /** Carries the once-per-window log flag. */
  entry: RateLimitEntry
  retryAfterMs: number
}

function reject(c: Context, r: Rejection) {
  const retryAfterSeconds = Math.max(1, Math.ceil(r.retryAfterMs / 1000))
  // Every 429 already gets an access line; this one names the client and
  // limit, once per window, so abuse and a misbehaving client are traceable.
  // Never the email or user id behind an identity bucket.
  if (!r.entry.reported) {
    r.entry.reported = true
    log.warn('ratelimit.blocked', { scope: r.scope, bucket: r.bucket, ip: r.ip, limit: r.limit, windowSeconds: r.windowMs / 1000, retryAfterSeconds })
  }
  c.header('Retry-After', String(retryAfterSeconds))
  return c.json({ error: 'Demasiadas solicitudes, intenta más tarde', errorCode: 'rate_limited' }, 429)
}

/** Every request from one IP counts toward `limit` per window. */
export function ipRateLimit(limit: number, windowMs: number, scope = 'global'): MiddlewareHandler {
  return async (c, next) => {
    const ip = clientIp(c)
    const entry = entryFor(`${scope}:ip:${ip}`, windowMs)
    if (entry.count >= limit) return reject(c, { scope, bucket: 'ip', ip, limit, windowMs, entry, retryAfterMs: entry.resetAt - Date.now() })
    entry.count++
    await next()
  }
}

/** Sign-in attempts one IP may have running at once: room for a class, not for a flood of parallel guesses. */
const MAX_IN_FLIGHT = 30

interface FailureLimit {
  scope: string
  /** Failed requests allowed per IP per window: high, because a whole school shares one IP. */
  limit: number
  windowMs: number
  /** Failures allowed per IP for one email or user, so one person's typos can't lock out the school. */
  identityLimit: number
  /** The email or user the attempt is for; undefined skips the identity bucket. */
  identity: (c: Context) => Promise<string | undefined> | string | undefined
}

/**
 * Only completed client errors (4xx) count, so correct sign-ins never use up a
 * school's limit and a server outage doesn't lock everyone out after recovery.
 * Parallel guesses are bounded separately by MAX_IN_FLIGHT.
 */
export function ipFailureRateLimit({ scope, limit, windowMs, identityLimit, identity }: FailureLimit): MiddlewareHandler {
  return async (c, next) => {
    const ip = clientIp(c)
    const ipKey = `${scope}:ip:${ip}`
    const failures = entryFor(ipKey, windowMs)
    if (failures.count >= limit) return reject(c, { scope, bucket: 'ip_failures', ip, limit, windowMs, entry: failures, retryAfterMs: failures.resetAt - Date.now() })
    const who = await identity(c)
    const identityKey = who ? `${scope}:ip-identity:${ip}:${who}` : null
    if (identityKey) {
      const mine = entryFor(identityKey, windowMs)
      if (mine.count >= identityLimit) return reject(c, { scope, bucket: 'ip_identity', ip, limit: identityLimit, windowMs, entry: mine, retryAfterMs: mine.resetAt - Date.now() })
    }
    const running = inFlight.get(ipKey) ?? 0
    if (running >= MAX_IN_FLIGHT) {
      // A slot frees within a second; the once-a-minute entry only rations the log line.
      return reject(c, { scope, bucket: 'in_flight', ip, limit: MAX_IN_FLIGHT, windowMs: MINUTE, entry: entryFor(`${ipKey}:in-flight`, MINUTE), retryAfterMs: 1000 })
    }
    inFlight.set(ipKey, running + 1)
    try {
      await next()
    } finally {
      const left = (inFlight.get(ipKey) ?? 1) - 1
      if (left > 0) inFlight.set(ipKey, left)
      else inFlight.delete(ipKey)
    }
    if (c.res.status >= 400 && c.res.status < 500) {
      // Looked up again: the window may have rolled over while the attempt ran.
      entryFor(ipKey, windowMs).count++
      if (identityKey) entryFor(identityKey, windowMs).count++
    }
  }
}

/** The email a sign-in or registration is for. Hono caches the parsed body, so the handler can read it again. */
async function bodyEmail(c: Context): Promise<string | undefined> {
  const body = await c.req.json().catch(() => null) as { email?: unknown } | null
  return typeof body?.email === 'string' ? body.email.toLowerCase().trim() || undefined : undefined
}

/** Failed password logins: 100 per 15 minutes per IP, 10 per IP for one email. */
export const loginRateLimit = () => ipFailureRateLimit({ scope: 'login', limit: 100, windowMs: 15 * MINUTE, identityLimit: 10, identity: bodyEmail })
/** Failed registrations (bad invite code, taken email): 100 per 15 minutes per IP, 10 per IP for one email. */
export const registerRateLimit = () => ipFailureRateLimit({ scope: 'register', limit: 100, windowMs: 15 * MINUTE, identityLimit: 10, identity: bodyEmail })
/** Wrong current passwords on change-password: 100 per 15 minutes per IP, 10 per IP for one user. Runs after auth. */
export const passwordRateLimit = () => ipFailureRateLimit({ scope: 'password', limit: 100, windowMs: 15 * MINUTE, identityLimit: 10, identity: (c) => c.get('user')?.sub })
/** Google sign-in starts, which write a row each: 300 per 15 minutes per IP, several classes at once. */
export const oauthRateLimit = () => ipRateLimit(300, 15 * MINUTE, 'oauth')
/** AI calls (assistant, agents, generation, AI grading): 300 per minute per IP, a large class at peak. */
export const aiRateLimit = () => ipRateLimit(300, MINUTE, 'ai')
/** File uploads: 300 per minute per IP, several teachers' 45-paper mass-grading batches at once. */
export const uploadRateLimit = () => ipRateLimit(300, MINUTE, 'upload')
/** Deletes: 30 per minute per IP. Slows a scripted wipe from a stolen session. */
export const writeRateLimit = () => ipRateLimit(30, MINUTE, 'write')
/** Teacher feature-usage beacons: 600 per minute per IP, shared by a school's teachers. The client drops events on 429. */
export const featureUsageRateLimit = () => ipRateLimit(600, MINUTE, 'feature-usage')
/** Backstop for every request. The per-scope limits above do the real work; a school shares one IP. */
export const globalRateLimit = () => ipRateLimit(3000, MINUTE, 'global')
