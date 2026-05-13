import { Hono } from 'hono'
import { db } from '../db/client'
import { authMiddleware, requireRole, type AppEnv } from '../middleware/auth'
import { newId } from '../utils/id'
import { runExplica } from '../services/agents/explica'
import { runResumia } from '../services/agents/resumia'
import { runDestaca } from '../services/agents/destaca'
import { runPlanifica } from '../services/agents/planifica'
import { runBusca } from '../services/agents/busca'

export const studentRoutes = new Hono<AppEnv>()
studentRoutes.use('*', authMiddleware)
studentRoutes.use('*', requireRole('estudiante'))

function getPromptLimits(schoolId: string, grade: number, groupName: string | null, studentId: string) {
  // Student-specific limit takes priority, then group/grade limit, then school default
  const specific = db.query(`
    SELECT daily_limit, busca_daily_limit, is_enabled FROM prompt_limits
    WHERE school_id = ? AND student_id = ?
    ORDER BY updated_at DESC LIMIT 1
  `).get(schoolId, studentId) as any

  const group = db.query(`
    SELECT daily_limit, busca_daily_limit, is_enabled FROM prompt_limits
    WHERE school_id = ? AND grade = ? AND (group_name = ? OR group_name IS NULL) AND student_id IS NULL
    ORDER BY group_name DESC, updated_at DESC LIMIT 1
  `).get(schoolId, grade, groupName) as any

  return {
    dailyLimit: specific?.daily_limit ?? group?.daily_limit ?? 30,
    buscaDailyLimit: specific?.busca_daily_limit ?? group?.busca_daily_limit ?? 10,
    isEnabled: (specific?.is_enabled ?? group?.is_enabled ?? 1) === 1,
  }
}

function countTodayPrompts(userId: string, agent?: string): number {
  const dayStart = Math.floor(Date.now() / 1000) - (new Date().getHours() * 3600 + new Date().getMinutes() * 60 + new Date().getSeconds())
  if (agent) {
    const row = db.query('SELECT COUNT(*) as cnt FROM prompt_logs WHERE user_id = ? AND agent = ? AND created_at >= ?')
      .get(userId, agent, dayStart) as any
    return row?.cnt ?? 0
  }
  const row = db.query('SELECT COUNT(*) as cnt FROM prompt_logs WHERE user_id = ? AND created_at >= ?')
    .get(userId, dayStart) as any
  return row?.cnt ?? 0
}

function logPrompt(params: {
  userId: string; schoolId: string; grade: number; groupName: string | null
  agent: string; subject: string | null; prompt: string; response: string; tokens: number
}) {
  db.run(`
    INSERT INTO prompt_logs (id, user_id, school_id, grade, group_name, agent, subject, prompt, response_preview, tokens_used)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `, [newId(), params.userId, params.schoolId, params.grade, params.groupName,
      params.agent, params.subject, params.prompt.slice(0, 500),
      params.response.slice(0, 300), params.tokens])
}

async function dispatchAgent(agent: string, body: any, user: any) {
  const grade = user.grade ?? 7
  switch (agent) {
    case 'explica':
      return runExplica({ prompt: body.prompt, grade, subject: body.subject })
    case 'resumia':
      return runResumia({ prompt: body.prompt, grade, subject: body.subject, tipo: body.tipo })
    case 'destaca':
      return runDestaca({ prompt: body.prompt, grade, subject: body.subject ?? '', studentId: user.sub, schoolId: user.schoolId, groupName: user.groupName })
    case 'planifica':
      return runPlanifica({ prompt: body.prompt, grade, subject: body.subject, sesiones: body.sesiones })
    case 'busca':
      return runBusca({ prompt: body.prompt, grade, subject: body.subject })
    default:
      throw new Error('Agente no válido')
  }
}

const VALID_AGENTS = ['explica', 'resumia', 'destaca', 'planifica', 'busca']

studentRoutes.post('/agent', async (c) => {
  const user = c.get('user')
  const body = await c.req.json().catch(() => null)

  if (!body?.agent || !body?.prompt) {
    return c.json({ error: 'Se requiere agente y prompt' }, 400)
  }

  const agent = String(body.agent).toLowerCase()
  if (!VALID_AGENTS.includes(agent)) {
    return c.json({ error: 'Agente no válido' }, 400)
  }

  const prompt = String(body.prompt).trim()
  if (!prompt) return c.json({ error: 'El prompt no puede estar vacío' }, 400)

  const limits = getPromptLimits(user.schoolId, user.grade ?? 7, user.groupName ?? null, user.sub)

  if (!limits.isEnabled) {
    return c.json({ error: 'El uso de IA está deshabilitado por tu maestro en este momento' }, 403)
  }

  const dailyTotal = countTodayPrompts(user.sub)
  const effectiveLimit = agent === 'busca' ? limits.buscaDailyLimit : limits.dailyLimit
  const agentCount = countTodayPrompts(user.sub, agent)

  if (agentCount >= effectiveLimit) {
    return c.json({
      error: `Alcanzaste el límite diario de ${effectiveLimit} consulta(s) para ${agent}. Intenta mañana.`,
      limitReached: true,
    }, 429)
  }

  if (agent !== 'busca' && dailyTotal >= limits.dailyLimit) {
    return c.json({
      error: `Alcanzaste el límite diario de ${limits.dailyLimit} consultas. Intenta mañana.`,
      limitReached: true,
    }, 429)
  }

  try {
    const result = await dispatchAgent(agent, body, user)
    logPrompt({
      userId: user.sub, schoolId: user.schoolId, grade: user.grade ?? 7,
      groupName: user.groupName ?? null, agent, subject: body.subject ?? null,
      prompt, response: (result as any).respuesta ?? '', tokens: (result as any).tokensUsed ?? 0,
    })
    return c.json({ ...result, promptsUsedToday: dailyTotal + 1, dailyLimit: limits.dailyLimit })
  } catch (err) {
    return c.json({ error: 'Error al procesar la solicitud. Intenta de nuevo.' }, 500)
  }
})

studentRoutes.get('/limits', async (c) => {
  const user = c.get('user')
  const limits = getPromptLimits(user.schoolId, user.grade ?? 7, user.groupName ?? null, user.sub)
  const todayTotal = countTodayPrompts(user.sub)
  const todayBusca = countTodayPrompts(user.sub, 'busca')
  return c.json({
    dailyLimit: limits.dailyLimit,
    buscaDailyLimit: limits.buscaDailyLimit,
    promptsUsedToday: todayTotal,
    buscaUsedToday: todayBusca,
    isEnabled: limits.isEnabled,
  })
})

studentRoutes.get('/toc/:subject', async (c) => {
  const user = c.get('user')
  const grade = user.grade ?? 7
  const subject = decodeURIComponent(c.req.param('subject'))
  const items = db.query(`
    SELECT unit_name, page_number, book_title, item_order
    FROM toc_items
    WHERE grade = ? AND subject = ?
    ORDER BY item_order ASC
  `).all(grade, subject) as any[]
  return c.json(items)
})

studentRoutes.get('/history', async (c) => {
  const user = c.get('user')
  const rows = db.query(`
    SELECT id, agent, subject, prompt, response_preview, tokens_used, created_at
    FROM prompt_logs WHERE user_id = ?
    ORDER BY created_at DESC LIMIT 50
  `).all(user.sub) as any[]
  return c.json(rows)
})

studentRoutes.get('/stats', async (c) => {
  const user = c.get('user')
  const userId = user.sub

  const totalRow = db.query('SELECT COUNT(*) as cnt FROM prompt_logs WHERE user_id = ?').get(userId) as any
  const totalPrompts: number = totalRow?.cnt ?? 0

  const sessionsRow = db.query(
    `SELECT COUNT(DISTINCT strftime('%Y-%m-%d', datetime(created_at, 'unixepoch', 'localtime'))) as cnt
     FROM prompt_logs WHERE user_id = ?`
  ).get(userId) as any
  const sessions: number = sessionsRow?.cnt ?? 0

  const days = db.query(
    `SELECT DISTINCT strftime('%Y-%m-%d', datetime(created_at, 'unixepoch', 'localtime')) as day
     FROM prompt_logs WHERE user_id = ? ORDER BY day DESC LIMIT 60`
  ).all(userId) as { day: string }[]

  let streak = 0
  if (days.length > 0) {
    const todayStr = new Date().toISOString().split('T')[0]
    const yesterdayStr = new Date(Date.now() - 86400000).toISOString().split('T')[0]
    const lastDay = days[0].day
    if (lastDay === todayStr || lastDay === yesterdayStr) {
      let expectedMs = new Date(lastDay).getTime()
      for (const { day } of days) {
        if (new Date(day).getTime() === expectedMs) {
          streak++
          expectedMs -= 86400000
        } else break
      }
    }
  }

  const subjects = db.query(
    `SELECT subject, COUNT(*) as count
     FROM prompt_logs WHERE user_id = ? AND subject IS NOT NULL AND subject != ''
     GROUP BY subject ORDER BY count DESC LIMIT 8`
  ).all(userId) as { subject: string; count: number }[]

  return c.json({ totalPrompts, sessions, streak, subjects })
})
