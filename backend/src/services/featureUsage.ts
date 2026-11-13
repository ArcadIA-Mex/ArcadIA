import type { MiddlewareHandler } from 'hono'
import { db, withTransaction } from '../db/runtime'
import type { AppEnv } from '../middleware/auth'
import { env } from '../utils/env'
import { USAGE_RETENTION_DAYS, serverUsageEvent, type UsageAction, type UsageFeature, type UsageOrigin } from '../../../shared/featureUsage'
import { log } from '../utils/logger'
const retention = Number(env('FEATURE_USAGE_RETENTION_DAYS') ?? USAGE_RETENTION_DAYS)
if (!Number.isInteger(retention) || retention < 1 || retention > USAGE_RETENTION_DAYS) throw new Error('FEATURE_USAGE_RETENTION_DAYS must be an integer from 1 to 30.')
export const featureUsageRetentionDays = retention
export const usageCutoff = (now = Date.now()) => Math.floor(now / 1000) - retention * 86400
export async function purgeExpiredFeatureUsage(now = Date.now()): Promise<void> {
  await db.run('DELETE FROM feature_usage_events WHERE created_at <= ?', [usageCutoff(now)])
}
export async function saveFeatureUsage(schoolId: string, role: string, events: Array<{ id: string; feature: UsageFeature; action: UsageAction }>, origin: UsageOrigin): Promise<number> {
  return withTransaction(async () => {
    let accepted = 0
    for (const event of events) {
      const row = await db.query(`INSERT INTO feature_usage_events (school_id, event_id, role, feature, action, origin, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ${db.now}) ON CONFLICT (school_id, event_id) DO NOTHING RETURNING event_id`)
        .get(schoolId, event.id, role, event.feature, event.action, origin)
      if (row) accepted++
    }
    return accepted
  })
}
export const recordTeacherUsage: MiddlewareHandler<AppEnv> = async (c, next) => {
  await next()
  if (c.res.status < 200 || c.res.status >= 300 || c.get('user').role !== 'docente') return
  const event = serverUsageEvent(c.req.method, c.req.path)
  if (!event) return
  try {
    if (event.condition) {
      const result = await c.res.clone().json() as Record<string, unknown>
      if (event.condition === 'released' ? result.released !== true : !(Number(result[event.condition]) > 0)) return
    }
    const user = c.get('user')
    await saveFeatureUsage(user.schoolId, user.role, [{ id: crypto.randomUUID(), feature: event.feature, action: event.action }], 'server')
  } catch { /* Tracking must never change a completed primary action or log its content. */ }
}
export function startFeatureUsageCleanup(): () => void {
  let running = false
  const tick = async () => {
    if (running) return
    running = true
    try { await purgeExpiredFeatureUsage() }
    catch (error) { log.error('usage.cleanup_failed', { error }) }
    finally { running = false }
  }
  void tick()
  const timer = setInterval(() => void tick(), 5 * 60_000)
  timer.unref()
  return () => clearInterval(timer)
}
