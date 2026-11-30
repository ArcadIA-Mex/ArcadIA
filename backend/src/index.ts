import { featureUsageRoutes } from './routes/featureUsage'
import { startFeatureUsageCleanup } from './services/featureUsage'
import { chatRoutes } from './routes/chats'
import { startSubmissionGradingWorker } from './services/submissionGradingQueue'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { secureHeaders } from 'hono/secure-headers'
import { db, initializeDatabase, isPostgres, DatabaseError } from './db/runtime'
import { importAllIndices } from './services/indexImport'
import { authRoutes } from './routes/auth'
import { adminRoutes } from './routes/admin'
import { teacherRoutes } from './routes/teacher'
import { studentRoutes } from './routes/student'
import { globalRateLimit, warnIfProxyUntrusted, writeRateLimit } from './middleware/rateLimit'
import { logPath, requestLog } from './middleware/requestLog'
import type { AppEnv } from './middleware/auth'
import { env, envList, envNumber } from './utils/env'
import { log } from './utils/logger'

const app = new Hono<AppEnv>()

// First, so every request — including CORS preflights and rate-limited ones —
// gets an id and an access line.
app.use('*', requestLog)

const allowedOrigins = [
  'https://arcadialearning.org',
  'https://www.arcadialearning.org',
  // The web dev server (web/, npm run dev).
  'http://localhost:3002',
  'http://127.0.0.1:3002',
  ...envList('ALLOWED_ORIGINS'),
]

// Origins already reported, so one misconfigured deploy doesn't flood the log.
// Capped: every distinct Origin header would otherwise be kept (and logged) forever.
const MAX_REPORTED_ORIGINS = 100
const rejectedOrigins = new Set<string>()
let rejectedOriginsCapped = false

app.use('*', cors({
  origin: (origin) => {
    if (!origin) return undefined
    if (allowedOrigins.includes(origin)) return origin
    // Allow Expo tunnel URLs (*.exp.direct) for local development
    if (origin.endsWith('.exp.direct')) return origin

    // Fail closed. This used to return allowedOrigins[0] — so an unknown origin
    // got `Access-Control-Allow-Origin: http://localhost:8081`, which never
    // matches the caller. The browser rejects the response and surfaces a bare
    // "Load failed", while the server logs a perfectly successful request.
    // Omitting the header blocks it just the same, but the cause is now visible.
    if (!rejectedOrigins.has(origin)) {
      if (rejectedOrigins.size < MAX_REPORTED_ORIGINS) {
        rejectedOrigins.add(origin)
        // warn, not error: a scanner or a stray tab triggers this too. A real
        // deployment's origin showing up here means ALLOWED_ORIGINS needs it.
        log.warn('cors.rejected', { origin: logPath(origin), allowed: allowedOrigins })
      } else if (!rejectedOriginsCapped) {
        rejectedOriginsCapped = true
        log.warn('cors.rejected_suppressed', { reported: MAX_REPORTED_ORIGINS })
      }
    }
    return undefined
  },
  allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
  // Lets the web client read the id back, so its support code matches our log,
  // and read how long a 429 asks it to wait.
  exposeHeaders: ['X-Request-Id', 'Retry-After'],
  credentials: true,
  maxAge: 86400,
}))

app.use('*', secureHeaders())

// A high per-IP backstop: a school shares one IP, so the per-scope limits do the real work.
app.use('*', globalRateLimit())
// Deletes get their own tighter bucket, which slows a scripted wipe from a stolen session.
app.on('DELETE', '/api/*', writeRateLimit())

app.get('/health', (c) => c.json({
  status: 'ok',
  timestamp: Date.now(),
  hasAI: !!(env('OPENROUTER_API_KEY') ?? env('OPENAI_API_KEY')),
  // Render sets these on every deploy, so /health shows which branch and commit is live.
  release: { branch: env('RENDER_GIT_BRANCH') ?? null, commit: env('RENDER_GIT_COMMIT')?.slice(0, 7) ?? null },
}))

/** Readiness is separate from process liveness; it verifies curriculum and retrieval content. */
app.get('/ready', async (c) => {
  const grades = [6, 7, 8, 10, 11, 12]
  const content = await db.query(`SELECT grade, COUNT(*) AS count FROM pdf_chunks GROUP BY grade`).all() as Array<{ grade: number; count: number }>
  const curriculum = await db.query(`SELECT grade, COUNT(*) AS count FROM toc_items GROUP BY grade`).all() as Array<{ grade: number; count: number }>
  const readiness = grades.map(grade => ({ grade,
    content: content.some(r => r.grade === grade && r.count > 0),
    curriculum: curriculum.some(r => r.grade === grade && r.count > 0),
  }))
  const ready = readiness.every(r => r.content && r.curriculum)
  return c.json({ status: ready ? 'ready' : 'incomplete', grades: readiness }, ready ? 200 : 503)
})

app.route('/api/usage', featureUsageRoutes)
app.route('/api/auth', authRoutes)
app.route('/api/admin', adminRoutes)
app.route('/api/teacher', teacherRoutes)
app.route('/api/student', studentRoutes)
app.route('/api/chats', chatRoutes)

app.notFound((c) => c.json({ error: 'Ruta no encontrada' }, 404))
app.onError((err, c) => {
  if (err instanceof DatabaseError && err.sqlstate === '23505') {
    return c.json({ error: 'El registro ya existe.' }, 409)
  }
  // The access line records status and timing; this one carries the cause.
  log.error('http.unhandled', {
    method: c.req.method,
    path: logPath(c.req.path),
    userId: c.get('user')?.sub,
    error: err,
  })
  return c.json({ error: 'Error interno del servidor' }, 500)
})

/**
 * Load bundled curriculum content into an empty database.
 *
 * Reads every SEP index JSON and gunzips a ~4.5 MB chunk archive, so it must
 * never run as an import side effect — tests would race against it writing
 * rows mid-assertion. `bootstrap()` awaits it; only the server entrypoint calls it.
 */
/**
 * Bumped whenever the index import produces a structurally different row shape.
 * A database whose marker is behind gets re-imported once, even though it
 * already has rows — the "grade has zero rows" gate below would otherwise skip
 * it forever and it would never gain disciplines, depths or page spans.
 */
const CURRICULUM_SCHEMA_VERSION = '2'

async function getMeta(key: string): Promise<string | null> {
  try {
    const row = await db.query('SELECT value FROM schema_meta WHERE key = ?').get(key) as { value: string } | null
    return row?.value ?? null
  } catch {
    return null
  }
}

async function setMeta(key: string, value: string): Promise<void> {
  await db.run(
    `INSERT INTO schema_meta (key, value, updated_at) VALUES (?, ?, ${db.now})
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = ${db.now}`,
    [key, value],
  )
}

export async function importBundledContent(): Promise<void> {
  const HS_GRADES = [10, 11, 12]
  const MS_GRADES = [6, 7, 8]
  const allGrades = [...MS_GRADES, ...HS_GRADES]

  const stale = (await getMeta('curriculum_version')) !== CURRICULUM_SCHEMA_VERSION
  const missing: number[] = []
  for (const g of allGrades) {
    const row = await db.query('SELECT COUNT(*) as cnt FROM toc_items WHERE grade = ?').get(g) as { cnt: number }
    if (row.cnt === 0) missing.push(g)
  }

  const toImport = stale ? allGrades : missing
  if (toImport.length > 0) {
    log.info('curriculum.import_started', { grades: toImport, reason: stale ? 'schema_changed' : 'missing', schemaVersion: CURRICULUM_SCHEMA_VERSION })
    await importAllIndices(toImport)
    await setMeta('curriculum_version', CURRICULUM_SCHEMA_VERSION)
  }

  // Load the bundled textbook text for any level that has none (a fresh database has neither).
  const { chunkCount, importBundledChunks } = await import('./services/bundledChunks')
  for (const level of ['secundaria', 'preparatoria'] as const) {
    if (chunkCount(level) === 0) await importBundledChunks(level)
  }

  // Resolve chunks to units. Cheap and idempotent, and it has to re-run whenever
  // either side changed, so it is not gated on the marker.
  const { bindChunksToUnits } = await import('./services/chunkBinding')
  await bindChunksToUnits({ verbose: true })
}

/** Prepare the database and load bundled content. Server entrypoint only. */
export async function bootstrap(): Promise<void> {
  await initializeDatabase()
  log.info('db.ready', { engine: isPostgres ? 'postgres' : 'sqlite' })
  if (!isPostgres) await importBundledContent()
}

// Only bootstrap when run as the server entrypoint. Importing this module for
// tests gives you `app` with routes mounted and nothing else.
if (import.meta.main) {
  await bootstrap()
  startSubmissionGradingWorker()
  startFeatureUsageCleanup()
  const aiKey = env('OPENROUTER_API_KEY') ?? env('OPENAI_API_KEY')
  log.info('server.started', {
    port: envNumber('PORT', 3001),
    ai: !!aiKey,
    branch: env('RENDER_GIT_BRANCH'),
    commit: env('RENDER_GIT_COMMIT')?.slice(0, 7),
  })
  warnIfProxyUntrusted()
  // Every AI feature answers with a placeholder until this is fixed.
  if (!aiKey) log.warn('ai.not_configured', { hint: 'Set OPENROUTER_API_KEY' })
}

export { app }

export default {
  port: envNumber('PORT', 3001),
  // Generation chains multiple LLM calls behind an 8-slot gate; Bun's 10s
  // default closes the socket mid-flight, which surfaces in the browser as a
  // bare "Load failed". Client budget is 90s, deliberately below this.
  idleTimeout: 120,
  fetch: app.fetch,
}
