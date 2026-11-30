import { atomicRoute } from '../../db/atomicRoute'
import { Hono } from 'hono'
import { db, lockPublication } from '../../db/runtime'
import type { AppEnv } from '../../middleware/auth'
import { aiRateLimit } from '../../middleware/rateLimit'
import { newId } from '../../utils/id'
import { log } from '../../utils/logger'
import { renumberPublishedQuizzes } from '../../services/publishedQuizzes'
import { GenerationError } from '../../services/generationError'
import { generateQuiz } from '../../services/quizGeneration'
import { fileOwnerOf, parseFileIds } from '../../services/fileGrounding'
import { markDraftPublished } from '../../services/assessmentDrafts'
import { validateQuizQuestions } from '@shared/assessments/quizQuestions'
import { getTeacherClass } from './shared'

/** Quiz generation, publishing, history and attempt management. */
export const quizzesRoutes = new Hono<AppEnv>()

// Quiz generation — grounded in ingested textbook for grade + subject
quizzesRoutes.post('/quiz', aiRateLimit(), async (c) => {
  const body = await c.req.json().catch(() => null)
  const user = c.get('user')
  // The class is the source of truth for grade and subject. `grade`/`subject`
  // in the body are a legacy fallback for clients that don't send `classId` yet.
  const cls = body?.classId ? await getTeacherClass(user, String(body.classId)) : null
  if (body?.classId && !cls) return c.json({ error: 'Clase no encontrada' }, 404)
  if (!body?.topic || (!cls && (!body?.grade || !body?.subject))) {
    return c.json({ error: 'Tema, grado y materia son requeridos' }, 400)
  }
  // Optional teacher files to ground on instead of the textbook.
  const fileIds = parseFileIds(body.fileIds)
  if (!fileIds) return c.json({ error: 'Lista de archivos no válida.', errorCode: 'file_ids_invalid' }, 400)
  const topic = String(body.topic).trim()
  const grade = cls?.grade ?? Number(body.grade)
  const subject = cls?.subject ?? String(body.subject).trim()
  try {
    return c.json(await generateQuiz({
      user, grade, subject, topic, questions: body.questions, language: body.language,
      // Files are checked inside the service before any AI call: someone else's file is a 404.
      ...(fileIds.length ? { source: { kind: 'files' as const, owner: fileOwnerOf(user), fileIds } } : {}),
    }))
  } catch (error) {
    if (error instanceof GenerationError) return c.json(error.body, error.status)
    throw error
  }
})

// Publish quiz to a class (students in that grade + group see it)
quizzesRoutes.post('/quizzes/publish', atomicRoute(async (c) => {
  const user = c.get('user')
  await lockPublication(`publications:${user.sub}`)
  const body = await c.req.json().catch(() => null)
  if (!body?.classId || !Array.isArray(body?.questions) || body.questions.length === 0) {
    return c.json({ error: 'Clase y preguntas son requeridos' }, 400)
  }
  const checked = validateQuizQuestions(body.questions)
  if (!checked.ok) {
    return c.json({
      error: 'Preguntas del cuestionario inválidas',
      errorCode: 'quiz_questions_invalid',
      errorParams: { question: checked.index === null ? '' : checked.index + 1, problem: checked.problem },
    }, 400)
  }
  const cls = (await getTeacherClass(user, String(body.classId)))
  if (!cls) return c.json({ error: 'Clase no encontrada' }, 404)

  await renumberPublishedQuizzes(user.sub, cls.grade, cls.group_name, cls.subject)

  const numRow = (await db.query(`
    SELECT COALESCE(MAX(quiz_number), 0) as n FROM published_quizzes
    WHERE teacher_id = ? AND grade = ? AND group_name = ? AND subject = ?
  `).get(user.sub, cls.grade, cls.group_name, cls.subject)) as { n: number }
  const quizNumber = (numRow?.n ?? 0) + 1
  const title = `Cuestionario ${quizNumber}`
  const id = newId()
  try {
    await db.run(`
      INSERT INTO published_quizzes (id, teacher_id, school_id, class_id, grade, group_name, subject, title, questions, quiz_number)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [id, user.sub, cls.school_id, cls.id, cls.grade, cls.group_name, cls.subject,
        title, JSON.stringify(checked.questions), quizNumber])
  } catch (err) {
    log.error('quizzes.publish_failed', { classId: cls.id, error: err })
    return c.json({ error: 'No se pudo guardar el quiz. Reinicia el servidor backend para aplicar migraciones.' }, 500)
  }
  // Publishing from a draft marks it used in the same transaction; a second publish rolls back.
  if (body.draftId !== undefined && !(typeof body.draftId === 'string' && await markDraftPublished(user, body.draftId, 'quiz', id))) {
    return c.json({ error: 'El borrador ya se publicó o ya no existe.', errorCode: 'draft_published' }, 409)
  }
  return c.json({ id, quiz_number: quizNumber, grade: cls.grade, group_name: cls.group_name, subject: cls.subject }, 201)
}))

quizzesRoutes.get('/quiz-history', async (c) => {
  const user = c.get('user')
  const grade = c.req.query('grade')
  const group = c.req.query('group')
  const subject = c.req.query('subject')
  const studentId = c.req.query('studentId')
  const quizId = c.req.query('quizId')

  if (grade && group && subject) {
    await renumberPublishedQuizzes(user.sub, Number(grade), group, subject)
  }

  const quizConds = ['pq.teacher_id = ?']
  const quizParams: unknown[] = [user.sub]
  if (grade) { quizConds.push('pq.grade = ?'); quizParams.push(Number(grade)) }
  if (group) { quizConds.push('pq.group_name = ?'); quizParams.push(group) }
  if (subject) { quizConds.push('pq.subject = ?'); quizParams.push(subject) }
  if (quizId) { quizConds.push('pq.id = ?'); quizParams.push(quizId) }

  const quizzes = (await db.query(`
    SELECT pq.id, pq.title, pq.grade, pq.group_name, pq.subject, pq.quiz_number, pq.created_at,
           COUNT(qa.id) as attempt_count
    FROM published_quizzes pq
    LEFT JOIN quiz_attempts qa ON qa.quiz_id = pq.id
    WHERE ${quizConds.join(' AND ')}
    GROUP BY pq.id
    ORDER BY pq.created_at DESC
  `).all(...quizParams)) as any[]

  const attemptConds = ['pq.teacher_id = ?']
  const attemptParams: unknown[] = [user.sub]
  if (grade) { attemptConds.push('pq.grade = ?'); attemptParams.push(Number(grade)) }
  if (group) { attemptConds.push('pq.group_name = ?'); attemptParams.push(group) }
  if (subject) { attemptConds.push('pq.subject = ?'); attemptParams.push(subject) }
  if (studentId) { attemptConds.push('qa.student_id = ?'); attemptParams.push(studentId) }
  if (quizId) { attemptConds.push('pq.id = ?'); attemptParams.push(quizId) }

  const attempts = (await db.query(`
    SELECT qa.id, qa.quiz_id, qa.student_id, qa.score, qa.total, qa.submitted_at,
           u.nombre as student_nombre, u.apellido as student_apellido,
           pq.title as quiz_title, pq.subject, pq.grade, pq.group_name, pq.quiz_number
    FROM quiz_attempts qa
    JOIN published_quizzes pq ON pq.id = qa.quiz_id
    JOIN users u ON u.id = qa.student_id
    WHERE ${attemptConds.join(' AND ')}
    ORDER BY qa.submitted_at DESC
  `).all(...attemptParams)) as any[]

  return c.json({ quizzes, attempts })
})

quizzesRoutes.delete('/quizzes/:id', atomicRoute(async (c) => {
  const user = c.get('user')
  await lockPublication(`publications:${user.sub}`)
  const quizId = c.req.param('id')
  const row = (await db.query(`
    SELECT id, grade, group_name, subject FROM published_quizzes
    WHERE id = ? AND teacher_id = ?
  `).get(quizId, user.sub)) as { id: string; grade: number; group_name: string; subject: string } | null
  if (!row) return c.json({ error: 'Quiz no encontrado' }, 404)
  await db.run('DELETE FROM quiz_attempts WHERE quiz_id = ?', [quizId])
  await db.run('DELETE FROM published_quizzes WHERE id = ?', [quizId])
  await renumberPublishedQuizzes(user.sub, row.grade, row.group_name, row.subject)
  return c.json({ ok: true })
}))

quizzesRoutes.delete('/quiz-attempts/:id', async (c) => {
  const user = c.get('user')
  const attemptId = c.req.param('id')
  const row = (await db.query(`
    SELECT qa.id FROM quiz_attempts qa
    JOIN published_quizzes pq ON pq.id = qa.quiz_id
    WHERE qa.id = ? AND pq.teacher_id = ?
  `).get(attemptId, user.sub))
  if (!row) return c.json({ error: 'Intento no encontrado' }, 404)
  await db.run('DELETE FROM quiz_attempts WHERE id = ?', [attemptId])
  return c.json({ ok: true })
})
