import type { Context, Next } from 'hono'
import { env } from '../utils/env'

interface RateLimitEntry {
  count: number
  resetAt: number
}

const store = new Map<string, RateLimitEntry>()

function check(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now()
  const entry = store.get(key)
  if (!entry || now > entry.resetAt) {
    store.set(key, { count: 1, resetAt: now + windowMs })
    return true
  }
  if (entry.count >= limit) return false
  entry.count++
  return true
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
 * request shares the `ip:unknown` bucket and suites would trip the 200/min
 * global limit (or the 10/15min login limit) partway through.
 */
export function __resetRateLimit(): void {
  store.clear()
}

export function ipRateLimit(limit: number, windowMs: number, scope = 'global') {
  return async (c: Context, next: Next) => {
    // Forwarded headers are caller-controlled unless deployment is behind a trusted proxy.
    const trustProxy = env('TRUST_PROXY') === '1' || env('NODE_ENV') === 'test'
    const forwarded = c.req.header('x-forwarded-for')?.split(',').at(-1)?.trim() || c.req.header('x-real-ip')
    const peer = c.env?.requestIP?.(c.req.raw)?.address
    const ip = (trustProxy ? forwarded : undefined) || peer || 'unknown'
    if (!check(`${scope}:ip:${ip}`, limit, windowMs)) {
      return c.json({ error: 'Demasiadas solicitudes, intenta más tarde' }, 429)
    }
    await next()
  }
}

/** Ephemeral abuse-control keys only; never retained in events. */
export function userRateLimit(limit: number, windowMs: number, scope: string) {
  return async (c: Context, next: Next) => {
    const user = c.get('user')
    if (!user || !check(`${scope}:user:${user.schoolId}:${user.sub}`, limit, windowMs)) return c.json({ error: 'Demasiadas solicitudes, intenta más tarde' }, 429)
    await next()
  }
}
export function loginRateLimit() {
  return ipRateLimit(10, 15 * 60 * 1000, 'login')
}
