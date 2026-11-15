import { restoreChat, saveChat, ChatRequestError } from '../services/chatHistory'
import { CRISIS_REPLY, checkStudentChatScope, answerTextbookSection } from '../services/studentChatScope'
import { SourcesNotFound, answerWithSources } from '../services/sourcedAnswer'
import { bodyLimit } from 'hono/body-limit'
import { atomicRoute } from '../db/atomicRoute'
import { validateAssignmentFile, downloadAssignmentFile } from '../services/assignmentFiles'
import { Hono } from 'hono'
import { db, withTransaction } from '../db/runtime'
import { authMiddleware, requireRole, type AppEnv } from '../middleware/auth'
import { newId } from '../utils/id'
import { errorName, log } from '../utils/logger'
import { parseStoredJson } from '../utils/storedJson'
import { withConversationContext } from '../utils/conversation'
import { runExplica } from '../services/agents/explica'
import { runResumia } from '../services/agents/resumia'
import { runDestaca } from '../services/agents/destaca'
import { runPlanifica } from '../services/agents/planifica'
import { runBusca } from '../services/agents/busca'
import { gradeSubmissionWithAI } from '../services/assignmentGrading'
import { getBookPage } from '../services/bookPages'
import { loadOpenWork, matchOpenWork, workIdFromContext } from '../services/assistant/openWork'
import { loadAnswerKeys } from '../services/assistant/hintGuard'
import { answerWithHints } from '../services/assistant/hints'
import { countTodayPrompts, getPromptLimits, reservePrompt, type PromptAgent } from '../services/studentQuota'
import { studyRoutes } from './studentStudy'
import { studentAssistantRoutes } from './studentAssistant'
import { studentFilesRoutes } from './studentFiles'

export const studentRoutes = new Hono<AppEnv>()
studentRoutes.use('*', authMiddleware)
studentRoutes.use('*', requireRole('estudiante'))
studentRoutes.route('/', studyRoutes)
studentRoutes.route('/', studentAssistantRoutes)
studentRoutes.route('/', studentFilesRoutes)

async function dispatchAgent(agent: string, body: any, user: any) {
  const grade = user.grade ?? 7
  const topic = body.topic ? String(body.topic).trim() : undefined
  switch (agent) {
    case 'explica':
      return runExplica({ prompt: body.prompt, grade, subject: body.subject, topic })
    case 'resumia':
      return runResumia({ prompt: body.prompt, grade, subject: body.subject, tipo: body.tipo, topic })
    case 'destaca':
      return (await runDestaca({ prompt: body.prompt, grade, subject: body.subject ?? '', studentId: user.sub, schoolId: user.schoolId, groupName: user.groupName, topic }))
    case 'planifica':
      return runPlanifica({ prompt: body.prompt, grade, subject: body.subject, sesiones: body.sesiones, topic })
    case 'busca':
      return runBusca({ prompt: body.prompt, grade, subject: body.subject, topic })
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
  if (prompt.length > 6000 || (body.conversation !== undefined && (!Array.isArray(body.conversation) || body.conversation.length > 6 || body.conversation.some((m:any) => !['user','assistant'].includes(m?.role) || typeof m?.text !== 'string' || m.text.length > 6000)))) return c.json({error:'Contexto inválido'},400)
  body.prompt = prompt
  body.agent = agent

  try { await restoreChat(body,user) } catch (error) {
    if (error instanceof ChatRequestError) return c.json({error:error.message},error.status)
    throw error
  }
  const limits = (await getPromptLimits(user.schoolId, user.grade ?? 7, user.groupName ?? null, user.sub))

  if (!limits.isEnabled) {
    return c.json({ error: 'El uso de IA está deshabilitado por tu maestro en este momento' }, 403)
  }

  const reservation = await reservePrompt(user, limits, { agent: agent as PromptAgent, subject: body.subject ?? null, prompt })
  if (!reservation.ok) return c.json(reservation.body, reservation.status)
  const reservationId = reservation.id

  try {
    const scope = await checkStudentChatScope(body,user)
    if (!scope.allowed && 'crisis' in scope && scope.crisis) {
      await db.run('DELETE FROM prompt_logs WHERE id = ?', [reservationId])
      // The request id is on the access line; never the message.
      log.warn('student_assistant.crisis', { route: 'agent' })
      const crisis = {respuesta:CRISIS_REPLY[body.language === 'en' ? 'en' : 'es'],crisis:true,questionUsed:false,promptsUsedToday:await countTodayPrompts(user.sub),dailyLimit:limits.dailyLimit}
      return c.json({...crisis,chat:await saveChat(body,user,crisis)})
    }
    if (!scope.allowed) {
      await db.run('DELETE FROM prompt_logs WHERE id = ?', [reservationId])
      const refusal = {respuesta:body.language === 'en' ? 'I can help with educational questions and studying. Please ask a learning question or choose a textbook section. No question was used.' : 'Puedo ayudarte con preguntas educativas y a estudiar. Haz una pregunta de aprendizaje o elige una sección del libro. No se utilizó ninguna consulta.',outOfScope:true,questionUsed:false,promptsUsedToday:await countTodayPrompts(user.sub),dailyLimit:limits.dailyLimit}
      const chat = await saveChat(body,user,refusal)
      return c.json({...refusal,chat})
    }
    const chatBody = {...body}
    body.subject = scope.subject
    // Hints only while the work is open. The deterministic match decides; the
    // classifier's homework flag can add hint mode but never remove it.
    const openWork = await loadOpenWork(user)
    const matches = matchOpenWork({prompt, history: body.conversation ?? [], workId: workIdFromContext(body.contextKey)}, openWork)
    const hintMode = matches.length > 0 || scope.homework
    const contextualBody = { ...body, prompt: withConversationContext(prompt, body.conversation ?? []) }
    let result
    try {
      result = hintMode
        ? await answerWithHints({prompt, conversation: body.conversation ?? [], language: body.language, grade: user.grade ?? 7, matches, keys: await loadAnswerKeys(user, matches)})
        // A standalone question: the textbooks first, then (switch on) the source library and the web.
        : ('generalEducation' in scope && scope.generalEducation) ? await answerWithSources({
            message: prompt, history: body.conversation ?? [], language: body.language === 'en' ? 'en' : 'es', grade: user.grade ?? 7,
            agent: agent === 'resumia' || agent === 'destaca' ? agent : 'explica', subject: scope.subject ?? undefined,
            libraryTopics: scope.topics ?? [], allowExternal: body.allowExternal !== false,
            student: { id: user.sub, schoolId: user.schoolId, groupName: user.groupName },
          })
        : scope.section ? await answerTextbookSection(scope,contextualBody) : await dispatchAgent(agent,contextualBody,user)
    } catch (error) {
      if (!(error instanceof SourcesNotFound)) throw error
      // Nothing answered it: say so, and give the question back.
      await db.run('DELETE FROM prompt_logs WHERE id = ?', [reservationId])
      const en = body.language === 'en'
      const notFound = {
        respuesta: error.code === 'not_in_textbooks'
          ? (en ? "I couldn't find this in any of your textbooks. Turn on “Allow academic sources” to search trusted websites too. No question was used." : 'No encontré esto en ninguno de tus libros. Activa «Permitir fuentes académicas» para buscar también en sitios confiables. No se utilizó ninguna consulta.')
          : (en ? "I couldn't find a reliable source that answers this. Try asking it another way. No question was used." : 'No encontré una fuente confiable que responda esto. Intenta preguntarlo de otra forma. No se utilizó ninguna consulta.'),
        notFound: error.code, questionUsed: false, promptsUsedToday: await countTodayPrompts(user.sub), dailyLimit: limits.dailyLimit,
      }
      return c.json({ ...notFound, chat: await saveChat(chatBody, user, notFound) })
    }
    const chat = await withTransaction(async () => {
      const saved = await saveChat(chatBody,user,result)
      await db.run('UPDATE prompt_logs SET subject = ?, response_preview = ?, tokens_used = ? WHERE id = ?',
      [scope.subject ?? matches[0]?.item.subject ?? null, String((result as any).respuesta ?? '').slice(0, 300), (result as any).tokensUsed ?? 0, reservationId])
      return saved
    })
    return c.json({ ...result, chat, promptsUsedToday: await countTodayPrompts(user.sub), dailyLimit: limits.dailyLimit })
  } catch (err) {
    await db.run('DELETE FROM prompt_logs WHERE id = ?', [reservationId])
    // Log with enough context to diagnose. This was previously swallowed
    // entirely, which made every student-facing agent failure invisible in
    // production — there was no way to tell an outage from a quiet day.
    // User, school and timing are on this request's access line (same requestId).
    log.error('student.agent_failed', { agent, grade: user.grade, promptChars: prompt.length, error: err })
    return c.json({ error: 'Error al procesar la solicitud. Intenta de nuevo.' }, 500)
  }
})

studentRoutes.get('/limits', async (c) => {
  const user = c.get('user')
  const limits = (await getPromptLimits(user.schoolId, user.grade ?? 7, user.groupName ?? null, user.sub))
  const todayTotal = (await countTodayPrompts(user.sub))
  const todayBusca = (await countTodayPrompts(user.sub, 'busca'))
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
  // Group by file, not by title. Several books used to be titled "General"
  // (the importer took the first discipline's name) and collapsed into a single
  // row here, hiding real books from the student.
  const books = (await db.query(`
    SELECT book_title, file_name, MIN(subject) AS subject,
           COUNT(*) as unit_count,
           MAX(page_number) as max_page
    FROM toc_items t
    WHERE t.grade = ? AND EXISTS (
      SELECT 1 FROM classes c WHERE c.school_id = ? AND c.grade = t.grade
        AND c.group_name = ? AND c.subject = t.subject AND c.is_active = 1
    )
    GROUP BY file_name, book_title
    ORDER BY subject, book_title
  `).all(grade,user.schoolId,user.groupName)) as any[]
  return c.json(books)
})

// `depth > 0` skips the discipline header rows. They carry no page and are not
// navigable, so the student list stays a flat sequence of units as before; the
// discipline itself travels on each unit row for grouping.
studentRoutes.get('/toc-book/:bookTitle', async (c) => {
  const user = c.get('user')
  const grade = user.grade ?? 7
  const bookTitle = decodeURIComponent(c.req.param('bookTitle'))
  const items = (await db.query(`
    SELECT id, unit_name, page_number, book_title, subject, item_order, depth, discipline, parent_id
    FROM toc_items t
    WHERE grade = ? AND book_title = ? AND depth > 0 AND EXISTS (
      SELECT 1 FROM classes c WHERE c.school_id = ? AND c.grade = t.grade
        AND c.group_name = ? AND c.subject = t.subject AND c.is_active = 1
    )
    ORDER BY item_order ASC
  `).all(grade,bookTitle,user.schoolId,user.groupName)) as any[]
  return c.json(items)
})

// One page of a textbook as extracted text, for the unit page's reader. Scoped to the
// student's grade like the index routes above.
studentRoutes.get('/book-page', async (c) => {
  const user = c.get('user')
  const grade = user.grade ?? 7
  const book = c.req.query('book')?.trim()
  const page = Number(c.req.query('page') ?? '')
  if (!book) return c.json({ error: 'Falta el libro' }, 400)
  const result = await getBookPage(grade, book, Number.isFinite(page) ? page : 0)
  if (!result) return c.json({ error: 'Este libro no tiene páginas disponibles' }, 404)
  return c.json(result)
})

studentRoutes.get('/toc/:subject', async (c) => {
  const user = c.get('user')
  const grade = user.grade ?? 7
  const subject = decodeURIComponent(c.req.param('subject'))
  const items = (await db.query(`
    SELECT id, unit_name, page_number, book_title, item_order, depth, discipline, parent_id
    FROM toc_items t
    WHERE grade = ? AND subject = ? AND depth > 0 AND EXISTS (
      SELECT 1 FROM classes c WHERE c.school_id = ? AND c.grade = t.grade
        AND c.group_name = ? AND c.subject = t.subject AND c.is_active = 1
    )
    ORDER BY item_order ASC
  `).all(grade,subject,user.schoolId,user.groupName)) as any[]
  return c.json(items)
})

// Resolve a displayed class subject to its curriculum TOC. Book titles in the
// index can be longer than the class label, so only return rows whose subject
// is an exact active enrollment match and whose book carries the class label.
studentRoutes.get('/toc-class/:subject', async (c) => {
  const user = c.get('user')
  const grade = user.grade ?? 7
  const subject = decodeURIComponent(c.req.param('subject'))
  const items = await db.query(`
    SELECT t.id, t.unit_name, t.page_number, t.book_title, t.subject, t.item_order, t.depth, t.discipline, t.parent_id
    FROM toc_items t
    WHERE t.grade = ? AND t.depth > 0 AND EXISTS (
      SELECT 1 FROM classes cl WHERE cl.school_id = ? AND cl.grade = t.grade
        AND cl.group_name = ? AND cl.subject = ? AND cl.is_active = 1
    ) AND (t.subject = ? OR t.book_title = ? OR t.book_title LIKE ?)
    ORDER BY t.item_order ASC
  `).all(grade, user.schoolId, user.groupName, subject, subject, subject, `${subject}%`)
  return c.json(items)
})

studentRoutes.get('/textbook-sections/:id', async (c) => {
  const user = c.get('user')
  const grade = user.grade ?? 7
  const section = await db.query(`SELECT t.* FROM toc_items t WHERE t.id = ? AND t.grade = ? AND t.depth > 0
    AND EXISTS (SELECT 1 FROM classes c WHERE c.school_id = ? AND c.grade = t.grade
      AND c.group_name = ? AND c.subject = t.subject AND c.is_active = 1)`)
    .get(c.req.param('id'),grade,user.schoolId,user.groupName) as any
  if (!section) return c.json({error:'Sección no encontrada'},404)
  const nextPage = await db.query(`SELECT MIN(page_number) AS page FROM toc_items WHERE grade = ? AND file_name = ? AND page_number > ?`)
    .get(grade,section.file_name,section.page_number) as any
  const pageEnd = section.page_end ?? (nextPage?.page ? nextPage.page - 1 : section.page_number)
  const rows = await db.query(`SELECT page_approx, content FROM pdf_chunks WHERE grade = ? AND subject = ?
    AND book_title = ? AND file_name = ? AND (unit_id = ? OR (page_approx >= ? AND page_approx <= ?))
    ORDER BY page_approx, chunk_index LIMIT 200`)
    .all(grade,section.subject,section.book_title,section.file_name,section.id,section.page_number,pageEnd) as any[]
  const grouped = new Map<number,string[]>()
  for (const row of rows) {
    const page = Number(row.page_approx ?? section.page_number ?? 1)
    const list = grouped.get(page) ?? []
    list.push(String(row.content ?? ''))
    grouped.set(page,list)
  }
  const pages = [...grouped].map(([page,contents])=>({page,content:contents.join('\n\n')}))
  const totalPages = await db.query('SELECT MAX(page_number) AS total FROM toc_items WHERE grade = ? AND file_name = ?')
    .get(grade,section.file_name) as any
  return c.json({section:{id:section.id,unit_name:section.unit_name,subject:section.subject,book_title:section.book_title,
    file_name:section.file_name,page_number:section.page_number,page_end:pageEnd},totalPages:totalPages?.total ?? pageEnd,pages})
})

studentRoutes.get('/history', async (c) => {
  const user = c.get('user')
  const rows = (await db.query(`
    SELECT id, agent, subject, prompt, response_preview, tokens_used, created_at
    FROM prompt_logs WHERE user_id = ?
    ORDER BY created_at DESC LIMIT 50
  `).all(user.sub)) as any[]
  return c.json(rows)
})

studentRoutes.get('/stats', async (c) => {
  const user = c.get('user')
  const userId = user.sub

  const totalRow = (await db.query('SELECT COUNT(*) as cnt FROM prompt_logs WHERE user_id = ?').get(userId)) as any
  const totalPrompts: number = totalRow?.cnt ?? 0

  const sessionsRow = (await db.query(
    `SELECT COUNT(DISTINCT ${db.day("created_at")}) as cnt
     FROM prompt_logs WHERE user_id = ?`
  ).get(userId)) as any
  const sessions: number = sessionsRow?.cnt ?? 0

  const days = (await db.query(
    `SELECT DISTINCT ${db.day("created_at")} as day
     FROM prompt_logs WHERE user_id = ? ORDER BY day DESC LIMIT 60`
  ).all(userId)) as { day: string }[]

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

  const subjects = (await db.query(
    `SELECT subject, COUNT(*) as count
     FROM prompt_logs WHERE user_id = ? AND subject IS NOT NULL AND subject != ''
     GROUP BY subject ORDER BY count DESC LIMIT 8`
  ).all(userId)) as { subject: string; count: number }[]

  return c.json({ totalPrompts, sessions, streak, subjects })
})

// ── Quizzes & assignments from teachers (matched by school + grade + group) ──

studentRoutes.get('/schedule', async (c) => {
  const user = c.get('user')
  if (!user.grade || !user.groupName) {
    return c.json([])
  }
  const rows = (await db.query(`
    SELECT c.id, c.grade, c.group_name, c.subject, c.day_of_week, c.start_time, c.end_time,
           c.is_active, c.created_at, c.teacher_id,
           u.nombre as teacher_nombre, u.apellido as teacher_apellido,
           0 as student_count, 0 as prompts_week, 0 as active_week
    FROM classes c
    JOIN users u ON u.id = c.teacher_id
    WHERE c.school_id = ? AND c.grade = ? AND c.group_name = ?
      AND c.is_active = 1
    ORDER BY c.day_of_week, c.start_time
  `).all(user.schoolId, user.grade, user.groupName)) as any[]
  return c.json(rows)
})

// Class notes published by teachers to the student's grade and group.
studentRoutes.get('/class-notes', async (c) => {
  const user = c.get('user')
  if (!user.grade || !user.groupName) return c.json([])
  const dateFilter = c.req.query('date')
  const params: any[] = [user.schoolId, user.grade, user.groupName]
  let sql = `
    SELECT n.id, n.class_id, n.note_date, n.content, n.created_at, n.updated_at,
           c.subject, u.nombre as teacher_nombre, u.apellido as teacher_apellido
    FROM class_notes n
    JOIN classes c ON c.id = n.class_id AND c.school_id = ? AND c.grade = ? AND c.group_name = ? AND c.is_active = 1
    JOIN users u ON u.id = c.teacher_id
  `
  if (dateFilter) {
    sql += ' WHERE n.note_date = ?'
    params.push(dateFilter)
  }
  sql += ' ORDER BY n.note_date DESC, c.subject ASC'
  const rows = (await db.query(sql).all(...params)) as any[]
  const notes = await Promise.all(rows.map(async (note) => {
    const files = (await db.query(`
      SELECT id, note_id, filename, mime_type, file_size, created_at
      FROM class_note_files WHERE note_id = ? ORDER BY created_at ASC
    `).all(note.id)) as any[]
    return { ...note, files }
  }))
  return c.json(notes)
})

// Students may download attachments only from notes belonging to their class.
studentRoutes.get('/class-note-files/:fileId', async (c) => {
  const user = c.get('user')
  const fileId = c.req.param('fileId')
  const file = (await db.query(`
    SELECT f.id, f.filename, f.mime_type, f.file_data
    FROM class_note_files f
    JOIN class_notes n ON n.id = f.note_id
    JOIN classes c ON c.id = n.class_id
    WHERE f.id = ? AND c.school_id = ? AND c.grade = ? AND c.group_name = ? AND c.is_active = 1
  `).get(fileId, user.schoolId, user.grade, user.groupName)) as any
  if (!file) return c.json({ error: 'Archivo no encontrado' }, 404)
  return c.json(file)
})

studentRoutes.get('/work', async (c) => {
  const user = c.get('user')
  const grade = user.grade
  const groupName = user.groupName
  if (!grade || !groupName) {
    return c.json({ quizzes: [], assignments: [] })
  }

  const quizzes = (await db.query(`
    SELECT pq.id, pq.title, pq.grade, pq.subject, pq.quiz_number, pq.created_at,
           u.nombre as teacher_nombre, u.apellido as teacher_apellido,
           qa.score, qa.total, qa.submitted_at
    FROM published_quizzes pq
    JOIN users u ON u.id = pq.teacher_id
    LEFT JOIN quiz_attempts qa ON qa.quiz_id = pq.id AND qa.student_id = ?
    WHERE pq.school_id = ? AND pq.grade = ? AND pq.group_name = ?
    ORDER BY pq.subject, pq.quiz_number
  `).all(user.sub, user.schoolId, grade, groupName)) as any[]

  const assignmentsRaw = (await db.query(`
    SELECT pa.id, pa.title, pa.subject, pa.grade, pa.instructions, pa.due_at, pa.created_at,
           pa.assignment_type, pa.max_score, pa.assignment_number,
           u.nombre as teacher_nombre, u.apellido as teacher_apellido,
           s.id as submission_id, s.status, s.score, s.submitted_at, s.released
    FROM published_assignments pa
    JOIN users u ON u.id = pa.teacher_id
    LEFT JOIN assignment_submissions s ON s.assignment_id = pa.id AND s.student_id = ?
    WHERE pa.school_id = ? AND pa.grade = ? AND pa.group_name = ?
    ORDER BY pa.created_at DESC
  `).all(user.sub, user.schoolId, grade, groupName)) as any[]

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
  const rows = (await db.query(sql).all(...params)) as any[]
  return c.json(rows)
})

studentRoutes.get('/quizzes/:id', async (c) => {
  const user = c.get('user')
  const quizId = c.req.param('id')
  const row = (await db.query(`
    SELECT pq.id, pq.title, pq.grade, pq.subject, pq.quiz_number, pq.questions,
           qa.score, qa.total, qa.answers, qa.submitted_at
    FROM published_quizzes pq
    LEFT JOIN quiz_attempts qa ON qa.quiz_id = pq.id AND qa.student_id = ?
    WHERE pq.id = ? AND pq.school_id = ? AND pq.grade = ? AND pq.group_name = ?
  `).get(user.sub, quizId, user.schoolId, user.grade, user.groupName)) as any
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

  const row = (await db.query(`
    SELECT pq.id, pq.questions FROM published_quizzes pq
    WHERE pq.id = ? AND pq.school_id = ? AND pq.grade = ? AND pq.group_name = ?
  `).get(quizId, user.schoolId, user.grade, user.groupName)) as any
  if (!row) return c.json({ error: 'Quiz no encontrado' }, 404)

  const existing = (await db.query('SELECT id FROM quiz_attempts WHERE quiz_id = ? AND student_id = ?')
    .get(quizId, user.sub))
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
  await db.run(`
    INSERT INTO quiz_attempts (id, quiz_id, student_id, answers, score, total)
    VALUES (?, ?, ?, ?, ?, ?)
  `, [attemptId, quizId, user.sub, JSON.stringify(answers), score, total])

  return c.json({ score, total, percent: total > 0 ? Math.round((score / total) * 100) : 0 })
})

studentRoutes.get('/assignments/:id', async (c) => {
  const user = c.get('user')
  const assignmentId = c.req.param('id')
  const row = (await db.query(`
    SELECT pa.id, pa.title, pa.subject, pa.grade, pa.instructions, pa.due_at, pa.created_at,
           pa.assignment_type, pa.questions, pa.max_score,
           u.nombre as teacher_nombre, u.apellido as teacher_apellido,
           s.id as submission_id, s.content, s.status, s.score, s.feedback, s.submitted_at, s.released
    FROM published_assignments pa
    JOIN users u ON u.id = pa.teacher_id
    LEFT JOIN assignment_submissions s ON s.assignment_id = pa.id AND s.student_id = ?
    WHERE pa.id = ? AND pa.school_id = ? AND pa.grade = ? AND pa.group_name = ?
  `).get(user.sub, assignmentId, user.schoolId, user.grade, user.groupName)) as any
  if (!row) return c.json({ error: 'Tarea no encontrada' }, 404)

  const rawQuestions = parseStoredJson<Array<{ text: string; points?: number; type?: string; options?: string[]; answer?: string }>>(
    row.questions, [], { table: 'published_assignments', rowId: row.id })

  // Withhold "answer" (the correct mcq/true_false/fill_blank option) until the
  // student has submitted — the same rule quiz answers already follow. Without
  // this, the JSON API response contains the answer key before the student
  // even opens the question, visible to anyone who checks the network tab.
  const attempted = !!row.submitted_at
  const questions = rawQuestions.map((q) => ({
    text: q.text,
    points: q.points,
    type: q.type,
    options: q.options,
    ...(attempted ? { answer: q.answer } : {}),
  }))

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
    file: row.submission_id ? await db.query('SELECT filename, mime_type, size_bytes FROM assignment_files WHERE submission_id = ?').get(row.submission_id) : null,
  })
})

studentRoutes.post('/assignments/:id/submit', async (c) => {
  const user = c.get('user')
  const assignmentId = c.req.param('id')
  const body = await c.req.json().catch(() => null)

  const row = (await db.query(`
    SELECT id, assignment_type, questions FROM published_assignments
    WHERE id = ? AND school_id = ? AND grade = ? AND group_name = ?
  `).get(assignmentId, user.schoolId, user.grade, user.groupName)) as any
  if (!row) return c.json({ error: 'Tarea no encontrada' }, 404)

  const existing = (await db.query('SELECT id FROM assignment_submissions WHERE assignment_id = ? AND student_id = ?')
    .get(assignmentId, user.sub))
  if (existing) return c.json({ error: 'Ya enviaste esta tarea' }, 409)

  if (row.assignment_type === 'upload') return c.json({ error: 'Adjunta tu archivo para entregar esta tarea' }, 400)

  let content: string
  if (row.assignment_type === 'qa') {
    const answers = Array.isArray(body?.answers)
      ? body.answers.map((a: unknown) => String(a ?? '').trim())
      : []
    const questions = parseStoredJson<Array<{ text: string }>>(row.questions ?? '[]', [], { table: 'published_assignments', rowId: assignmentId })
    if (answers.length !== questions.length || answers.some((a: string) => !a)) {
      return c.json({ error: 'Responde todas las preguntas antes de entregar' }, 400)
    }
    content = JSON.stringify({ answers })
  } else {
    if (!body?.content?.trim()) return c.json({ error: 'Contenido requerido' }, 400)
    content = String(body.content).trim()
  }

  const id = newId()
  await db.run(`
    INSERT INTO assignment_submissions (id, assignment_id, student_id, content, status)
    VALUES (?, ?, ?, ?, 'pending')
  `, [id, assignmentId, user.sub, content])

  // Draft a grade immediately so the teacher has something to review.
  // Only an explicit teacher action can release it.
  //
  // The result lands in ai_score/ai_feedback and stays unreleased by default.
  // It used to be written there AND flagged released=1, but every read path
  // returns score/feedback — so the grade existed in the database and was
  // invisible to everyone. Releasing now means copying it into score/feedback.
  let aiScore: number | null = null
  let aiFeedback: string | null = null
  let gradingError: string | null = null
  let released = false

  const assignment = (await db.query(`
    SELECT instructions, assignment_type, max_score, subject, questions, rubric, rubric_plan, rubric_version
    FROM published_assignments WHERE id = ?
  `).get(assignmentId)) as any

  try {
    const questions = parseStoredJson<Array<{ text: string }>>(assignment?.questions, [], { table: 'published_assignments', rowId: assignmentId })

    const gradeResult = await gradeSubmissionWithAI({
      rubricPlan: assignment.rubric_plan,
      assignmentType: assignment.assignment_type ?? 'comprehension',
      instructions: assignment.instructions ?? '',
      questions,
      // Use the teacher's own rubric. The grading prompt is built around rubric
      // fidelity ("califica ÚNICAMENTE según la rúbrica del maestro"), so
      // substituting a generic one made that instruction meaningless.
      rubric: assignment.rubric?.trim()
        || `Sé justo y proporciona retroalimentación constructiva. Puntuación máxima: ${assignment.max_score ?? 100} puntos.`,
      maxScore: assignment.max_score ?? 100,
      submissionContent: content,
      subject: assignment.subject ?? 'General',
      studentName: 'Estudiante',
    })
    aiScore = gradeResult.score
    aiFeedback = gradeResult.feedback
    released = false
    const breakdownJson = gradeResult.questionBreakdown
      ? JSON.stringify(gradeResult.questionBreakdown)
      : null

    await db.run(`
      UPDATE assignment_submissions
      SET ai_score = ?, ai_feedback = ?, grading_method = 'ai', status = 'graded',
          released = ?, score = ?, feedback = ?, question_breakdown = ?, grading_audit = ?, draft_version = ?,
          grading_attempts = grading_attempts + 1, grading_error = NULL,
          graded_at = ${db.now}
      WHERE id = ? AND released = 0 AND (SELECT rubric_version FROM published_assignments WHERE id = assignment_submissions.assignment_id) = ?
    `, [
      aiScore, aiFeedback,
      released ? 1 : 0,
      released ? aiScore : null,
      released ? aiFeedback : null,
      breakdownJson,
      gradeResult.rubricAudit ?? null, assignment.rubric_version,
      id, assignment.rubric_version,
    ])
  } catch (err) {
    // Leave the row pending for the teacher, but record WHY. Swallowing this
    // made a provider outage indistinguishable from nobody having submitted.
    gradingError = 'grade_evaluation_failed'
    // Left pending for the teacher with the reason saved. Error class only: the
    // message can quote the model's reply; AI failures are in ai.* lines.
    log.warn('grading.submit_failed', { assignmentId, submissionId: id, errorClass: errorName(err) })
    await db.run(
      `UPDATE assignment_submissions
       SET grading_error = ?, grading_attempts = grading_attempts + 1
       WHERE id = ?`,
      [gradingError, id],
    )
  }

  return c.json({
    id,
    status: gradingError ? 'pending' : 'graded',
    released,
    // Only surface the grade when it has actually been released to the student.
    score: released ? aiScore : null,
    feedback: released ? aiFeedback : null,
    grade_pending: !gradingError && !released,
  }, 201)
})

// File and submission are committed together; no orphaned uploads or partial submissions.
studentRoutes.post('/assignments/:id/submit-file', bodyLimit({ maxSize: 15 * 1024 * 1024 }), atomicRoute(async c => {
  const user = c.get('user')
  const assignment = await db.query(`SELECT id FROM published_assignments
    WHERE id = ? AND school_id = ? AND grade = ? AND group_name = ? AND assignment_type = 'upload'`)
    .get(c.req.param('id'), user.schoolId, user.grade, user.groupName)
  if (!assignment) return c.json({ error: 'Tarea no encontrada' }, 404)
  const existing = await db.query('SELECT id FROM assignment_submissions WHERE assignment_id = ? AND student_id = ?').get(c.req.param('id'), user.sub)
  if (existing) return c.json({ error: 'Ya enviaste esta tarea' }, 409)
  const body = await c.req.json().catch(() => null)
  const file = validateAssignmentFile(body?.file)
  if (!file) return c.json({ error: 'Archivo inválido. PDF, DOCX, TXT, PNG o JPG, no vacío, máximo 10 MB.' }, 400)
  if (body?.content != null && (typeof body.content !== 'string' || body.content.length > 10000)) return c.json({ error: 'Comentario inválido' }, 400)
  const id = newId()
  await db.run(`INSERT INTO assignment_submissions (id, assignment_id, student_id, content, status)
    VALUES (?, ?, ?, ?, 'pending')`, [id, c.req.param('id'), user.sub, body?.content?.trim() ?? ''])
  await db.run(`INSERT INTO assignment_files (submission_id, filename, mime_type, size_bytes, file_data)
    VALUES (?, ?, ?, ?, ?)`, [id, file.filename, file.mime_type, file.size_bytes, file.file_data])
  return c.json({ id, status: 'pending' }, 201)
}))
studentRoutes.get('/submissions/:id/preview', c => downloadAssignmentFile(c, 'estudiante', true))
studentRoutes.get('/submissions/:id/file', c => downloadAssignmentFile(c, 'estudiante'))
