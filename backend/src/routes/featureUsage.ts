import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { authMiddleware, requireRole, type AppEnv } from '../middleware/auth'
import { userRateLimit } from '../middleware/rateLimit'
import { db } from '../db/runtime'
import { mexicoDayStart } from '../utils/calendar'
import { featureUsageRetentionDays, purgeExpiredFeatureUsage, saveFeatureUsage, usageCutoff } from '../services/featureUsage'
import { MAX_USAGE_BATCH, USAGE_FEATURES, USAGE_RETENTION_DAYS, validUsageEvent, type FeatureUsageReport } from '../../../shared/featureUsage'
export const featureUsageRoutes = new Hono<AppEnv>()
featureUsageRoutes.use('*', authMiddleware, requireRole('docente'))
featureUsageRoutes.post('/events', userRateLimit(60, 60_000, 'feature-usage'), bodyLimit({ maxSize: 16 * 1024, onError: c => c.json({ error: 'Eventos demasiado grandes.' }, 413) }), async c => {
  let body
  try { body = await c.req.json() }
  catch (error) {
    if (error instanceof Error && error.name === 'BodyLimitError') return c.json({ error: 'Eventos demasiado grandes.' }, 413)
    return c.json({ error: 'Eventos de uso inválidos.' }, 400)
  }
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length !== 1 || !Array.isArray(body.events) || body.events.length < 1 || body.events.length > MAX_USAGE_BATCH || !body.events.every(validUsageEvent)) return c.json({ error: 'Eventos de uso inválidos.' }, 400)
  const user = c.get('user')
  await purgeExpiredFeatureUsage()
  return c.json({ accepted: await saveFeatureUsage(user.schoolId, user.role, body.events, 'ui') })
})
export const adminFeatureUsageRoutes = new Hono<AppEnv>()
// Mounted after admin authentication. Never accepts a caller-supplied school.
adminFeatureUsageRoutes.get('/feature-usage', async c => {
  const query = c.req.query()
  const requestedDays = Number(query.days ?? Math.min(7, featureUsageRetentionDays))
  if (Object.keys(query).some(key => !['days', 'feature'].includes(key)) || !Number.isInteger(requestedDays) || requestedDays < 1 || requestedDays > USAGE_RETENTION_DAYS || query.feature !== undefined && !USAGE_FEATURES.includes(query.feature as typeof USAGE_FEATURES[number])) return c.json({ error: 'Filtros de uso inválidos.' }, 400)
  const days = Math.min(requestedDays, featureUsageRetentionDays)
  await purgeExpiredFeatureUsage()
  const now = Math.floor(Date.now() / 1000)
  const from = Math.max(usageCutoff(), mexicoDayStart() - (days - 1) * 86400)
  const filter = query.feature === undefined ? '' : ' AND feature = ?'
  const params = [c.get('user').schoolId, from, now, ...(query.feature === undefined ? [] : [query.feature])]
  const where = `school_id = ? AND created_at >= ? AND created_at <= ?${filter}`
  // One snapshot keeps daily and overall totals consistent during concurrent writes.
  const rows = await db.query(`SELECT ${db.day('created_at')} AS day, feature, action, origin, COUNT(*) AS count FROM feature_usage_events WHERE ${where}
    GROUP BY ${db.day('created_at')}, feature, action, origin ORDER BY day, feature, origin, action LIMIT 1000`).all(...params) as Array<FeatureUsageReport['summary'][number] & { day: string }>
  const totals = new Map<string, FeatureUsageReport['summary'][number]>()
  const dates = new Map<string, FeatureUsageReport['daily'][number]>()
  for (const row of rows) {
    const key = `${row.feature}:${row.action}:${row.origin}`
    const total = totals.get(key) ?? { feature: row.feature, action: row.action, origin: row.origin, count: 0 }
    total.count += row.count
    totals.set(key, total)
    const dayKey = `${row.day}:${row.origin}`
    const daily = dates.get(dayKey) ?? { day: row.day, origin: row.origin, count: 0 }
    daily.count += row.count
    dates.set(dayKey, daily)
  }
  const summary = [...totals.values()]
  const daily = [...dates.values()]
  return c.json({ days, retentionDays: featureUsageRetentionDays, timezone: 'America/Mexico_City', summary, daily })
})
