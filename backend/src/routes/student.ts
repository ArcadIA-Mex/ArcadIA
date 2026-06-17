import { Hono } from 'hono'
import { db } from '../db/client'
import { authMiddleware, requireRole, type AppEnv } from '../middleware/auth'
import { newId } from '../utils/id'
import { runExplica } from '../services/agents/explica'
import { runResumia } from '../services/agents/resumia'
import { runDestaca } from '../services/agents/destaca'
import { runPlanifica } from '../services/agents/planifica'
import { runBusca } from '../services/agents/busca'
import { gradeSubmissionWithAI } from '../services/assignmentGrading'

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

studentRoutes.get('/books', async (c) => {
  const user = c.get('user')
  const grade = user.grade ?? 7
  const books = db.query(`
    SELECT book_title, file_name, subject,
           COUNT(*) as unit_count,
           MAX(page_number) as max_page
    FROM toc_items
    WHERE grade = ?
    GROUP BY book_title
    ORDER BY subject, book_title
  `).all(grade) as any[]
  return c.json(books)
})

studentRoutes.get('/toc-book/:bookTitle', async (c) => {
  const user = c.get('user')
  const grade = user.grade ?? 7
  const bookTitle = decodeURIComponent(c.req.param('bookTitle'))
  const items = db.query(`
    SELECT unit_name, page_number, book_title, subject, item_order
    FROM toc_items
    WHERE grade = ? AND book_title = ?
    ORDER BY item_order ASC
  `).all(grade, bookTitle) as any[]
  return c.json(items)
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

// ── Quizzes & assignments from teachers (matched by school + grade + group) ──

studentRoutes.get('/schedule', async (c) => {
  const user = c.get('user')
  if (!user.grade || !user.groupName) {
    return c.json([])
  }
  const rows = db.query(`
    SELECT c.id, c.grade, c.group_name, c.subject, c.day_of_week, c.start_time, c.end_time,
           c.is_active, c.created_at, c.teacher_id,
           u.nombre as teacher_nombre, u.apellido as teacher_apellido,
           0 as student_count, 0 as prompts_week, 0 as active_week
    FROM classes c
    JOIN users u ON u.id = c.teacher_id
    WHERE c.school_id = ? AND c.grade = ? AND c.group_name = ?
      AND c.is_active = 1
      AND c.day_of_week IS NOT NULL AND c.start_time IS NOT NULL
    ORDER BY c.day_of_week, c.start_time
  `).all(user.schoolId, user.grade, user.groupName) as any[]
  return c.json(rows)
})

studentRoutes.get('/work', async (c) => {
  const user = c.get('user')
  const grade = user.grade
  const groupName = user.groupName
  if (!grade || !groupName) {
    return c.json({ quizzes: [], assignments: [] })
  }

  const { renumberQuizzesVisibleToStudent } = await import('../services/publishedQuizzes')
  renumberQuizzesVisibleToStudent(user.schoolId, grade, groupName)

  const quizzes = db.query(`
    SELECT pq.id, pq.title, pq.grade, pq.subject, pq.quiz_number, pq.created_at,
           u.nombre as teacher_nombre, u.apellido as teacher_apellido,
           qa.score, qa.total, qa.submitted_at
    FROM published_quizzes pq
    JOIN users u ON u.id = pq.teacher_id
    LEFT JOIN quiz_attempts qa ON qa.quiz_id = pq.id AND qa.student_id = ?
    WHERE pq.school_id = ? AND pq.grade = ? AND pq.group_name = ?
    ORDER BY pq.subject, pq.quiz_number
  `).all(user.sub, user.schoolId, grade, groupName) as any[]

  const assignmentsRaw = db.query(`
    SELECT pa.id, pa.title, pa.subject, pa.grade, pa.instructions, pa.due_at, pa.created_at,
           pa.assignment_type, pa.max_score, pa.assignment_number,
           u.nombre as teacher_nombre, u.apellido as teacher_apellido,
           s.id as submission_id, s.status, s.score, s.submitted_at, s.released
    FROM published_assignments pa
    JOIN users u ON u.id = pa.teacher_id
    LEFT JOIN assignment_submissions s ON s.assignment_id = pa.id AND s.student_id = ?
    WHERE pa.school_id = ? AND pa.grade = ? AND pa.group_name = ?
    ORDER BY pa.created_at DESC
  `).all(user.sub, user.schoolId, grade, groupName) as any[]

  const assignments = assignmentsRaw.map((a) => ({
    ...a,
    score: a.released === 1 ? a.score : null,
  }))

  return c.json({ quizzes, assignments })
})

studentRoutes.get('/quiz-history', async (c) => {
  const user = c.get('user')
  const subject = c.req.query('subject')
  const params: unknown[] = [user.sub, user.schoolId]
  let sql = `
    SELECT pq.id, pq.title, pq.grade, pq.subject, pq.quiz_number,
           qa.score, qa.total, qa.submitted_at,
           u.nombre as teacher_nombre, u.apellido as teacher_apellido
    FROM quiz_attempts qa
    JOIN published_quizzes pq ON pq.id = qa.quiz_id
    JOIN users u ON u.id = pq.teacher_id
    WHERE qa.student_id = ? AND pq.school_id = ?
  `
  if (subject) {
    sql += ' AND pq.subject = ?'
    params.push(subject)
  }
  sql += ' ORDER BY qa.submitted_at DESC'
  const rows = db.query(sql).all(...params) as any[]
  return c.json(rows)
})

studentRoutes.get('/quizzes/:id', async (c) => {
  const user = c.get('user')
  const quizId = c.req.param('id')
  const row = db.query(`
    SELECT pq.id, pq.title, pq.grade, pq.subject, pq.quiz_number, pq.questions,
           qa.score, qa.total, qa.answers, qa.submitted_at
    FROM published_quizzes pq
    LEFT JOIN quiz_attempts qa ON qa.quiz_id = pq.id AND qa.student_id = ?
    WHERE pq.id = ? AND pq.school_id = ? AND pq.grade = ? AND pq.group_name = ?
  `).get(user.sub, quizId, user.schoolId, user.grade, user.groupName) as any
  if (!row) return c.json({ error: 'Quiz no encontrado' }, 404)

  const fullQuestions = JSON.parse(row.questions) as Array<{
    pregunta: string; opciones: string[]; respuesta: string; explicacion?: string
  }>
  const attempted = !!row.submitted_at
  const studentAnswers = attempted
    ? (JSON.parse(row.answers) as string[])
    : []
  const questions = fullQuestions.map((q, i) => ({
    pregunta: q.pregunta,
    opciones: q.opciones,
    ...(attempted ? { respuesta: q.respuesta, explicacion: q.explicacion } : {}),
    ...(attempted ? { student_answer: studentAnswers[i] ?? '' } : {}),
  }))

  return c.json({
    id: row.id,
    title: row.title,
    grade: row.grade,
    subject: row.subject,
    quiz_number: row.quiz_number,
    questions,
    attempt: attempted
      ? { score: row.score, total: row.total, submitted_at: row.submitted_at, answers: studentAnswers }
      : null,
  })
})

studentRoutes.post('/quizzes/:id/submit', async (c) => {
  const user = c.get('user')
  const quizId = c.req.param('id')
  const body = await c.req.json().catch(() => null)
  if (!Array.isArray(body?.answers)) {
    return c.json({ error: 'Respuestas requeridas' }, 400)
  }

  const row = db.query(`
    SELECT pq.id, pq.questions FROM published_quizzes pq
    WHERE pq.id = ? AND pq.school_id = ? AND pq.grade = ? AND pq.group_name = ?
  `).get(quizId, user.schoolId, user.grade, user.groupName) as any
  if (!row) return c.json({ error: 'Quiz no encontrado' }, 404)

  const existing = db.query('SELECT id FROM quiz_attempts WHERE quiz_id = ? AND student_id = ?')
    .get(quizId, user.sub)
  if (existing) return c.json({ error: 'Ya enviaste este quiz' }, 409)

  const fullQuestions = JSON.parse(row.questions) as Array<{ respuesta: string }>
  const answers: string[] = body.answers
  let score = 0
  for (let i = 0; i < fullQuestions.length; i++) {
    const given = (answers[i] ?? '').trim().toLowerCase()
    const correct = (fullQuestions[i].respuesta ?? '').trim().toLowerCase()
    if (given && correct && given === correct) score++
  }
  const total = fullQuestions.length
  const attemptId = newId()
  db.run(`
    INSERT INTO quiz_attempts (id, quiz_id, student_id, answers, score, total)
    VALUES (?, ?, ?, ?, ?, ?)
  `, [attemptId, quizId, user.sub, JSON.stringify(answers), score, total])

  return c.json({ score, total, percent: total > 0 ? Math.round((score / total) * 100) : 0 })
})

studentRoutes.get('/assignments/:id', async (c) => {
  const user = c.get('user')
  const assignmentId = c.req.param('id')
  const row = db.query(`
    SELECT pa.id, pa.title, pa.subject, pa.grade, pa.instructions, pa.due_at, pa.created_at,
           pa.assignment_type, pa.questions, pa.max_score,
           u.nombre as teacher_nombre, u.apellido as teacher_apellido,
           s.id as submission_id, s.content, s.status, s.score, s.feedback, s.submitted_at, s.released
    FROM published_assignments pa
    JOIN users u ON u.id = pa.teacher_id
    LEFT JOIN assignment_submissions s ON s.assignment_id = pa.id AND s.student_id = ?
    WHERE pa.id = ? AND pa.school_id = ? AND pa.grade = ? AND pa.group_name = ?
  `).get(user.sub, assignmentId, user.schoolId, user.grade, user.groupName) as any
  if (!row) return c.json({ error: 'Tarea no encontrada' }, 404)

  let questions: Array<{ text: string }> = []
  if (row.questions) {
    try { questions = JSON.parse(row.questions) } catch { questions = [] }
  }

  const released = row.released === 1
  return c.json({
    id: row.id,
    title: row.title,
    subject: row.subject,
    grade: row.grade,
    instructions: row.instructions,
    due_at: row.due_at,
    created_at: row.created_at,
    assignment_type: row.assignment_type ?? 'comprehension',
    questions,
    max_score: row.max_score ?? 100,
    teacher_nombre: row.teacher_nombre,
    teacher_apellido: row.teacher_apellido,
    submission_id: row.submission_id,
    content: row.content,
    status: row.status,
    score: released ? row.score : null,
    feedback: released ? row.feedback : null,
    submitted_at: row.submitted_at,
    grade_pending: row.status === 'graded' && !released,
  })
})

studentRoutes.post('/assignments/:id/submit', async (c) => {
  const user = c.get('user')
  const assignmentId = c.req.param('id')
  const body = await c.req.json().catch(() => null)

  const row = db.query(`
    SELECT id, assignment_type, questions FROM published_assignments
    WHERE id = ? AND school_id = ? AND grade = ? AND group_name = ?
  `).get(assignmentId, user.schoolId, user.grade, user.groupName) as any
  if (!row) return c.json({ error: 'Tarea no encontrada' }, 404)

  const existing = db.query('SELECT id FROM assignment_submissions WHERE assignment_id = ? AND student_id = ?')
    .get(assignmentId, user.sub)
  if (existing) return c.json({ error: 'Ya enviaste esta tarea' }, 409)

  let content: string
  if (row.assignment_type === 'qa') {
    const answers = Array.isArray(body?.answers)
      ? body.answers.map((a: unknown) => String(a ?? '').trim())
      : []
    let questions: Array<{ text: string }> = []
    try { questions = JSON.parse(row.questions ?? '[]') } catch { questions = [] }
    if (answers.length !== questions.length || answers.some((a: string) => !a)) {
      return c.json({ error: 'Responde todas las preguntas antes de entregar' }, 400)
    }
    content = JSON.stringify({ answers })
  } else {
    if (!body?.content?.trim()) return c.json({ error: 'Contenido requerido' }, 400)
    content = String(body.content).trim()
  }

  const id = newId()
  db.run(`
    INSERT INTO assignment_submissions (id, assignment_id, student_id, content, status)
    VALUES (?, ?, ?, ?, 'pending')
  `, [id, assignmentId, user.sub, content])

  // Auto-grade immediately so student sees feedback right away.
  // Teacher can still review and adjust if needed via the confirm endpoint.
  let aiScore: number | null = null
  let aiFeedback: string | null = null
  try {
    const assignment = db.query(`
      SELECT instructions, assignment_type, max_score, subject, questions
      FROM published_assignments WHERE id = ?
    `).get(assignmentId) as any

    let questions: Array<{ text: string }> = []
    if (assignment?.questions) {
      try { questions = JSON.parse(assignment.questions) } catch { questions = [] }
    }

    const studentInfo = db.query('SELECT nombre, apellido FROM users WHERE id = ?').get(user.sub) as any
    const gradeResult = await gradeSubmissionWithAI({
      assignmentType: assignment.assignment_type ?? 'comprehension',
      instructions: assignment.instructions ?? '',
      questions,
      rubric: `Sé justo y proporciona retroalimentación constructiva. Puntuación máxima: ${assignment.max_score ?? 100} puntos.`,
      maxScore: assignment.max_score ?? 100,
      submissionContent: content,
      subject: assignment.subject ?? 'General',
      studentName: studentInfo ? `${studentInfo.nombre ?? ''} ${studentInfo.apellido ?? ''}`.trim() : 'Estudiante',
    })
    aiScore = gradeResult.score
    aiFeedback = gradeResult.feedback

    // Update with AI grade and mark as released so student immediately sees feedback
    db.run(`
      UPDATE assignment_submissions
      SET ai_score = ?, ai_feedback = ?, grading_method = 'ai', status = 'graded', released = 1, graded_at = unixepoch()
      WHERE id = ?
    `, [aiScore, aiFeedback, id])
  } catch {
    // If auto-grading fails, leave it pending for teacher to grade manually
  }

  return c.json({ id, status: 'graded', ai_score: aiScore, ai_feedback: aiFeedback }, 201)
})
