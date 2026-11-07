import { atomicRoute } from '../../db/atomicRoute'
import { Hono } from 'hono'
import { db, lockPublication } from '../../db/runtime'
import type { AppEnv } from '../../middleware/auth'
import { newId } from '../../utils/id'
import { callAI } from '../../services/openai'
import { normalizeText } from '../../services/queryExpander'
import { renumberPublishedQuizzes } from '../../services/publishedQuizzes'
import { buildQuizSystemPrompt, dropDuplicateStems, duplicateSignature, filterOffTopicQuestions, parseQuizLines, sanitizeQuizQuestions, type QuizLang, type QuizQuestion } from '../../services/quizPipeline'
import { QUIZ_GENERATION_COUNT, validateQuizQuestions } from '@shared/assessments/quizQuestions'
import { getTeacherClass } from './shared'

/** Quiz generation, publishing, history and attempt management. */
export const quizzesRoutes = new Hono<AppEnv>()

// Draft-level cross-generation dedup: dropDuplicateStems() only checks stems
// from *published* quizzes, which is empty for a class with no published quiz
// yet — so a teacher regenerating a draft a few times before publishing (the
// common flow, especially combined with the no-refresh-needed fix) kept seeing
// the same question (e.g. the "8, 15, 17 triangle" example) every time. This
// remembers stems from unpublished /quiz calls too, per teacher+grade+subject.
const draftStemCache = new Map<string, { stems: Set<string>; expiresAt: number }>()

const DRAFT_STEM_TTL_MS = 30 * 60 * 1000

function draftStemKey(teacherId: string, grade: number, subject: string): string {
  return `${teacherId}:${grade}:${subject}`
}

function getDraftStems(teacherId: string, grade: number, subject: string): Set<string> {
  const entry = draftStemCache.get(draftStemKey(teacherId, grade, subject))
  if (!entry || Date.now() > entry.expiresAt) return new Set()
  return entry.stems
}

function addDraftStems(teacherId: string, grade: number, subject: string, questions: QuizQuestion[]): void {
  const key = draftStemKey(teacherId, grade, subject)
  const stems = getDraftStems(teacherId, grade, subject)
  for (const q of questions) stems.add(duplicateSignature(q.pregunta))
  draftStemCache.set(key, { stems, expiresAt: Date.now() + DRAFT_STEM_TTL_MS })
}

const draftStemCleanup = setInterval(() => {
  const now = Date.now()
  for (const [key, entry] of draftStemCache) {
    if (now > entry.expiresAt) draftStemCache.delete(key)
  }
}, 5 * 60 * 1000)

draftStemCleanup.unref?.()

/** Test-only: clear all counters. Without this, draft stems from an earlier
 * test's /quiz calls leak into a later test using the same teacher+grade+subject,
 * over-filtering its results — the same class of problem __resetRateLimit() solves. */
export function __resetDraftStemCache(): void {
  draftStemCache.clear()
}

// Quiz generation — grounded in ingested textbook for grade + subject
quizzesRoutes.post('/quiz', async (c) => {
  const body = await c.req.json().catch(() => null)
  const user = c.get('user')
  // The class is the source of truth for grade and subject. `grade`/`subject`
  // in the body are a legacy fallback for clients that don't send `classId` yet.
  const cls = body?.classId ? await getTeacherClass(user, String(body.classId)) : null
  if (body?.classId && !cls) return c.json({ error: 'Clase no encontrada' }, 404)
  if (!body?.topic || (!cls && (!body?.grade || !body?.subject))) {
    return c.json({ error: 'Tema, grado y materia son requeridos' }, 400)
  }
  const topic = String(body.topic).trim()
  const grade = cls?.grade ?? Number(body.grade)
  const subject = cls?.subject ?? String(body.subject).trim()
  const { searchChunksForSubjectQuiz, buildContext, getSubjectChunkCount } = await import('../../services/rag')

  const chunkCount = (await getSubjectChunkCount(grade, subject))
  if (chunkCount === 0) {
    return c.json({
      error: `No hay contenido del libro para ${subject} en este grado. Pide al administrador que ingrese los PDF de la materia.`,
      errorCode: 'book_content_missing',
      errorParams: { subject },
    }, 400)
  }

  // ── Topic-in-corpus validation ─────────────────────────────────────────────
  // Fetch all TOC units for this subject. If none are loaded (import-indices
  // hasn't run yet), skip the check so we don't block all generation.
  // When the TOC is present, every meaningful word (≥4 chars) in the topic
  // must appear in at least one unit name (accent-insensitive via normalizeText).
  // Zero overlap means the topic is out of scope: return 422 with the actual
  // unit list so the teacher can pick a valid topic from the same response body.
  const allTocUnits = (await db.query(
    `SELECT unit_name, depth, discipline, is_exact_science FROM toc_items
     WHERE grade = ? AND subject = ? AND depth > 0 ORDER BY item_order`,
  ).all(grade, subject)) as { unit_name: string; depth: number; discipline: string | null; is_exact_science: number | null }[]

  // Whether the topic matches a unit the ingest pipeline already flagged as
  // exact-science — a far more reliable signal than the keyword regexes in
  // isExactScience() for subjects like "Saberes y Pensamiento Científico",
  // where a topic such as "El teorema de Pitágoras" shares no keyword with
  // either regex but is unambiguously math per the book's own TOC metadata.
  let unitIsExactScience = false

  if (allTocUnits.length > 0) {
    const topicNorm = normalizeText(topic)
    const topicWords = topicNorm.split(/\s+/).filter((w) => w.length >= 4)

    if (topicWords.length > 0) {
      const matchedUnits = allTocUnits.filter((row) => {
        const unitNorm = normalizeText(row.unit_name)
        return topicWords.some((w) => unitNorm.includes(w))
      })
      const topicInToc = matchedUnits.length > 0
      unitIsExactScience = matchedUnits.some((row) => row.is_exact_science === 1)

      if (!topicInToc) {
        // Top-level units only. This used to filter on a leading space AFTER
        // trimming, so the filter never matched and section titles leaked into
        // the suggestions. `depth` makes the intent explicit.
        const availableTopics = allTocUnits
          .filter((r) => r.depth === 1)
          .map((r) => r.unit_name.trim())
          .slice(0, 15)
        return c.json({
          error: `"${topic}" no está en el índice del libro de ${subject}. Elige un tema de la lista.`,
          errorCode: 'book_topic_not_in_index',
          errorParams: { topic, subject },
          topicNotFound: true,
          availableTopics,
        }, 422)
      }
    }
  }

  // Compute topic terms early so the pre-generation relevance check and the
  // post-generation filter oracle both use the same normalized word list.
  const topicTerms = normalizeText(topic)
    .split(/\s+/)
    .filter((w) => w.length >= 4)

  const chunks = await searchChunksForSubjectQuiz(topic, grade, subject, 10)
  if (chunks.length === 0) {
    return c.json({
      error: 'No se encontró contenido del libro para ese tema. Prueba en español (ej. «comprensión lectora») o palabras del libro.',
      errorCode: 'book_topic_content_missing',
    }, 400)
  }

  // Pre-generation guard: if none of the retrieved chunks contain any word from
  // the topic name, the RAG returned completely unrelated content (e.g. triangle
  // inequality chunks when the teacher asked for "Fracciones"). Abort here with
  // a clear message rather than generating contaminated questions.
  if (topicTerms.length > 0) {
    const onTopicCount = chunks.filter((c) => {
      const content = normalizeText(c.content)
      return topicTerms.some((t) => content.includes(t))
    }).length
    if (onTopicCount === 0) {
      return c.json({
        error: `El libro no tiene contenido directo sobre "${topic}". Puede que use otra terminología. Prueba reformular el tema.`,
        errorCode: 'book_topic_off_topic',
        errorParams: { topic },
      }, 400)
    }
  }

  const context = buildContext(chunks)
  const books = [...new Set(chunks.map((ch) => ch.bookTitle))]
  const numQ = Math.min(Math.max(Number(body.questions) || 5, QUIZ_GENERATION_COUNT.min), QUIZ_GENERATION_COUNT.max)
  // Ask the AI for more than needed so filtering losses don't short-change the
  // teacher. After all filters run we trim back to numQ before returning.
  const askFor = Math.min(numQ + 3, 13)
  const maxTok = Math.max(1600, askFor * 220)
  const lang: QuizLang = body.language === 'en' ? 'en' : 'es'

  // Cross-generation deduplication: collect stems of every question already
  // published by this teacher for this grade+subject. Generated questions that
  // match any of these stems are removed before the result is returned.
  const publishedRows = (await db.query(`
    SELECT questions FROM published_quizzes
    WHERE teacher_id = ? AND grade = ? AND subject = ?
    ORDER BY created_at DESC LIMIT 20
  `).all(user.sub, grade, subject)) as { questions: string }[]

  const publishedStems = new Set<string>()
  for (const row of publishedRows) {
    try {
      const qs = JSON.parse(row.questions) as Array<{ pregunta: string }>
      for (const q of qs) {
        if (q?.pregunta) publishedStems.add(duplicateSignature(q.pregunta))
      }
    } catch {}
  }
  for (const stem of getDraftStems(user.sub, grade, subject)) publishedStems.add(stem)

  const deduplicateAgainstPublished = (qs: QuizQuestion[]) =>
    dropDuplicateStems(qs, publishedStems)

  // filterOffTopicQuestions builds its vocabulary from the Spanish source
  // chunks and checks generated questions for word overlap — a real defense
  // against contamination in Spanish output, but it has zero overlap with
  // English-translated questions by construction (different language
  // entirely), so it silently rejected every English question regardless of
  // topic. The pre-generation checks above (topic-in-TOC, on-topic chunk
  // count) already validate against the Spanish source before generation
  // even runs, so English output isn't left unguarded — just skip this
  // Spanish-specific post-check for it.
  const applyOffTopicFilter = (qs: QuizQuestion[]) =>
    lang === 'en' ? qs : filterOffTopicQuestions(qs, chunks, topicTerms)

  const result = await callAI({
    systemPrompt: buildQuizSystemPrompt(askFor, topic, subject, grade, context, lang, unitIsExactScience),
    userMessage: lang === 'en'
      ? `Book topic / unit: ${topic}`
      : `Tema o unidad del libro: ${topic}`,
    maxTokens: maxTok,
    temperature: 0.35,
  })

  let questions = deduplicateAgainstPublished(applyOffTopicFilter(
    sanitizeQuizQuestions(parseQuizLines(result.text), topic, lang, subject, unitIsExactScience),
  ))

  if (questions.length < numQ) {
    const retryLang = lang === 'en' ? 'English' : 'español'
    const retry = await callAI({
      systemPrompt: `${buildQuizSystemPrompt(askFor, topic, subject, grade, context, lang, unitIsExactScience)}

Generate ${askFor} distinct questions. Output language: ${retryLang} only.`,
      userMessage: lang === 'en'
        ? `Generate ${askFor} questions about: ${topic}`
        : `Genera ${askFor} preguntas sobre: ${topic}`,
      maxTokens: maxTok,
      temperature: 0.3,
    })
    const retryQuestions = deduplicateAgainstPublished(applyOffTopicFilter(
      sanitizeQuizQuestions(parseQuizLines(retry.text), topic, lang, subject, unitIsExactScience),
    ))
    // Merge: keep valid questions from both passes (retry fills gaps, first pass isn't discarded)
    const seen = new Set(questions.map((q) => duplicateSignature(q.pregunta)))
    for (const q of retryQuestions) {
      if (!seen.has(duplicateSignature(q.pregunta))) {
        questions = [...questions, q]
        seen.add(duplicateSignature(q.pregunta))
      }
      if (questions.length >= numQ) break
    }
  }

  if (questions.length === 0) {
    return c.json({
      error: lang === 'en'
        ? 'Could not generate valid questions from the book. Try another topic or regenerate.'
        : 'No se pudieron generar preguntas válidas desde el libro. Prueba otro tema o regenera.',
    }, 422)
  }

  // Trim to the count the teacher actually requested (the buffer may have
  // produced more after filtering losses are absorbed by the extra questions).
  questions = questions.slice(0, numQ)

  // Remember these stems so the next draft regeneration for this teacher +
  // grade + subject (before anything is published) doesn't repeat them.
  addDraftStems(user.sub, grade, subject, questions)

  return c.json({
    questions,
    topic,
    grade,
    subject,
    books,
    chunkCount: chunks.length,
    language: lang,
  })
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
    console.error('[quizzes/publish]', err)
    return c.json({ error: 'No se pudo guardar el quiz. Reinicia el servidor backend para aplicar migraciones.' }, 500)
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
