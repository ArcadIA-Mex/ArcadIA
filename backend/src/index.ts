import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { secureHeaders } from 'hono/secure-headers'
import { db, initDB } from './db/client'
import { importAllIndices } from './scripts/import-indices'
import { importHsChunks } from './scripts/import-hs-chunks'
import { authRoutes } from './routes/auth'
import { adminRoutes } from './routes/admin'
import { teacherRoutes } from './routes/teacher'
import { studentRoutes } from './routes/student'
import { ipRateLimit } from './middleware/rateLimit'

const app = new Hono()

const allowedOrigins = [
  'http://localhost:8081',
  'http://localhost:19006',
  'http://localhost:3000',
  'http://localhost:3001',
  'http://127.0.0.1:8081',
  ...(process.env.ALLOWED_ORIGINS?.split(',').map(o => o.trim()) ?? []),
]

app.use('*', cors({
  origin: (origin) => {
    if (!origin) return allowedOrigins[0]
    if (allowedOrigins.includes(origin)) return origin
    // Allow Expo tunnel URLs (*.exp.direct) for local development
    if (origin.endsWith('.exp.direct')) return origin
    return allowedOrigins[0]
  },
  allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowHeaders: ['Content-Type', 'Authorization'],
  credentials: true,
  maxAge: 86400,
}))

app.use('*', secureHeaders())

// Global rate limit: 200 requests per minute per IP
app.use('*', ipRateLimit(200, 60 * 1000))

app.get('/health', (c) => c.json({
  status: 'ok',
  timestamp: Date.now(),
  hasAI: !!(process.env.OPENROUTER_API_KEY ?? process.env.OPENAI_API_KEY),
}))

app.route('/api/auth', authRoutes)
app.route('/api/admin', adminRoutes)
app.route('/api/teacher', teacherRoutes)
app.route('/api/student', studentRoutes)

app.notFound((c) => c.json({ error: 'Ruta no encontrada' }, 404))
app.onError((err, c) => {
  console.error('[Error]', err)
  return c.json({ error: 'Error interno del servidor' }, 500)
})

initDB()
console.log('✅ Base de datos lista')

// Auto-import TOC indices from bundled JSON files if any grade is missing data
;(async () => {
  const HS_GRADES = [10, 11, 12]
  const MS_GRADES = [6, 7, 8]
  const allGrades = [...MS_GRADES, ...HS_GRADES]
  const missing = allGrades.filter(g => {
    const row = db.query('SELECT COUNT(*) as cnt FROM toc_items WHERE grade = ?').get(g) as { cnt: number }
    return row.cnt === 0
  })
  if (missing.length > 0) {
    console.log(`📚 Importando índices para grados: ${missing.join(', ')}...`)
    await importAllIndices(missing)
  }

  // Auto-import HS pdf_chunks from bundled file if missing
  const hsChunkCount = (db.query('SELECT COUNT(*) as cnt FROM pdf_chunks WHERE grade >= 10').get() as { cnt: number }).cnt
  if (hsChunkCount === 0) {
    console.log('📦 Importando fragmentos PDF de preparatoria...')
    await importHsChunks()
  }
})()
console.log(`🚀 Servidor ArcadIA corriendo en http://localhost:${process.env.PORT ?? 3001}`)
const aiKey = process.env.OPENROUTER_API_KEY ?? process.env.OPENAI_API_KEY
console.log(`🤖 IA: ${aiKey ? '✅ Activa' : '⚠️  Sin API key — configura OPENROUTER_API_KEY en .env'}`)

export default {
  port: Number(process.env.PORT ?? 3001),
  fetch: app.fetch,
}
