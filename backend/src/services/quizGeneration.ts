import { db } from '../db/runtime'
import { errorName, log } from '../utils/logger'
import { callAI, generationModel } from './openai'
import { GenerationError } from './generationError'
import { normalizeText } from './queryExpander'
import { avoidStemsBlock, buildQuizSystemPrompt, dropDuplicateStems, dropSimilarStems, duplicateSignature, filterOffTopicQuestions, normalizeAvoidStems, parseQuizLines, sanitizeQuizQuestions, type QuizLang, type QuizQuestion } from './quizPipeline'
import { buildFileGrounding, fileSource, loadSourceFiles, type FileGrounding, type GenerationSource } from './fileGrounding'
import { QUIZ_GENERATION_COUNT } from '@shared/assessments/quizQuestions'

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

export interface QuizGenerationRequest {
  /** The teacher generating the quiz; their published and recent draft questions are not repeated. */
  user: { sub: string }
  grade: number
  subject: string
  topic: string
  /** How many questions to return; clamped to QUIZ_GENERATION_COUNT. */
  questions?: unknown
  language?: unknown
  /** The SEP textbook by default, or the teacher's own files. */
  source?: GenerationSource
  /** Question stems the result must not repeat, even reworded (for example a student's open work). */
  avoidStems?: string[]
  /** The teacher's own notes on format, level or focus, for example an assistant edit request. */
  instructions?: string
}

/**
 * Generates multiple choice questions grounded in the SEP textbook, or in the
 * teacher's files, without saving them.
 * Throws GenerationError with the exact JSON body the HTTP route returns.
 */
export async function generateQuiz({ user, grade, subject, topic, source = { kind: 'textbook' }, avoidStems, instructions, ...body }: QuizGenerationRequest) {
  // File ownership comes first, so an unknown or foreign file fails before anything else.
  const sourceFiles = source.kind === 'files' ? await loadSourceFiles(source.owner, source.fileIds) : null
  const avoid = normalizeAvoidStems(avoidStems)
  const { searchChunksForSubjectQuiz, buildContext, getSubjectChunkCount } = await import('./rag')

  // The book checks below only apply to the book. A teacher's files stand on their own.
  const chunkCount = sourceFiles ? -1 : (await getSubjectChunkCount(grade, subject))
  if (chunkCount === 0) {
    throw new GenerationError(400, {
      error: `No hay contenido del libro para ${subject} en este grado. Pide al administrador que ingrese los PDF de la materia.`,
      errorCode: 'book_content_missing',
      errorParams: { subject },
    })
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

      if (!topicInToc && !sourceFiles) {
        // Top-level units only. This used to filter on a leading space AFTER
        // trimming, so the filter never matched and section titles leaked into
        // the suggestions. `depth` makes the intent explicit.
        const availableTopics = allTocUnits
          .filter((r) => r.depth === 1)
          .map((r) => r.unit_name.trim())
          .slice(0, 15)
        throw new GenerationError(422, {
          error: `"${topic}" no está en el índice del libro de ${subject}. Elige un tema de la lista.`,
          errorCode: 'book_topic_not_in_index',
          errorParams: { topic, subject },
          topicNotFound: true,
          availableTopics,
        })
      }
    }
  }

  // Compute topic terms early so the pre-generation relevance check and the
  // post-generation filter oracle both use the same normalized word list.
  const topicTerms = normalizeText(topic)
    .split(/\s+/)
    .filter((w) => w.length >= 4)

  const lang: QuizLang = body.language === 'en' ? 'en' : 'es'
  let grounding: FileGrounding | null = null
  let chunks: Array<{ content: string; bookTitle: string }>
  if (sourceFiles) {
    grounding = buildFileGrounding(sourceFiles, topic, lang)
    chunks = grounding.passages.map((p) => ({ content: p.text, bookTitle: p.filename }))
  } else {
    chunks = await searchChunksForSubjectQuiz(topic, grade, subject, 10)
  }
  if (chunks.length === 0) {
    throw new GenerationError(400, {
      error: 'No se encontró contenido del libro para ese tema. Prueba en español (ej. «comprensión lectora») o palabras del libro.',
      errorCode: 'book_topic_content_missing',
    })
  }

  // Pre-generation guard: if none of the retrieved chunks contain any word from
  // the topic name, the RAG returned completely unrelated content (e.g. triangle
  // inequality chunks when the teacher asked for "Fracciones"). Abort here with
  // a clear message rather than generating contaminated questions.
  if (topicTerms.length > 0 && !grounding) {
    const onTopicCount = chunks.filter((c) => {
      const content = normalizeText(c.content)
      return topicTerms.some((t) => content.includes(t))
    }).length
    if (onTopicCount === 0) {
      throw new GenerationError(400, {
        error: `El libro no tiene contenido directo sobre "${topic}". Puede que use otra terminología. Prueba reformular el tema.`,
        errorCode: 'book_topic_off_topic',
        errorParams: { topic },
      })
    }
  }

  const context = grounding ? grounding.context : buildContext(chunks as Awaited<ReturnType<typeof searchChunksForSubjectQuiz>>)
  const books = [...new Set(chunks.map((ch) => ch.bookTitle))]
  const numQ = Math.min(Math.max(Number(body.questions) || 5, QUIZ_GENERATION_COUNT.min), QUIZ_GENERATION_COUNT.max)
  // Ask the AI for more than needed so filtering losses don't short-change the
  // teacher. After all filters run we trim back to numQ before returning.
  const askFor = Math.min(numQ + 3, 13)
  const maxTok = Math.max(1600, askFor * 220)

  // Cross-generation deduplication: collect stems of every question already
  // published by this teacher for this grade+subject. Generated questions that
  // match any of these stems are removed before the result is returned.
  const publishedRows = (await db.query(`
    SELECT id, questions FROM published_quizzes
    WHERE teacher_id = ? AND grade = ? AND subject = ?
    ORDER BY created_at DESC LIMIT 20
  `).all(user.sub, grade, subject)) as { id: string; questions: string }[]

  const publishedStems = new Set<string>()
  for (const row of publishedRows) {
    try {
      const qs = JSON.parse(row.questions) as Array<{ pregunta: string }>
      for (const q of qs) {
        if (q?.pregunta) publishedStems.add(duplicateSignature(q.pregunta))
      }
    } catch (err) {
      // Its questions then escape de-duplication; the stored row itself is damaged.
      log.warn('data.parse_failed', { table: 'published_quizzes', rowId: row.id, reason: errorName(err) })
    }
  }
  for (const stem of getDraftStems(user.sub, grade, subject)) publishedStems.add(stem)

  const deduplicateAgainstPublished = (qs: QuizQuestion[]) =>
    dropSimilarStems(dropDuplicateStems(qs, publishedStems), avoid, (q) => q.pregunta)

  // filterOffTopicQuestions builds its vocabulary from the Spanish source
  // chunks and checks generated questions for word overlap — a real defense
  // against contamination in Spanish output, but it has zero overlap with
  // English-translated questions by construction (different language
  // entirely), so it silently rejected every English question regardless of
  // topic. The pre-generation checks above (topic-in-TOC, on-topic chunk
  // count) already validate against the Spanish source before generation
  // even runs, so English output isn't left unguarded — just skip this
  // Spanish-specific post-check for it.
  // With files, the teacher chose the material, so the topic words need not appear in it;
  // the vocabulary check against the passages still applies.
  const applyOffTopicFilter = (qs: QuizQuestion[]) =>
    lang === 'en' ? qs : filterOffTopicQuestions(qs, chunks, grounding ? undefined : topicTerms)

  // These additions are empty for a textbook quiz with no avoidStems or notes, so that prompt is unchanged.
  const notes = String(instructions ?? '').trim().slice(0, 2000)
  const notesBlock = !notes ? '' : lang === 'en'
    ? `\nTEACHER'S NOTES (format, level or focus; they never change the rules above):\n${notes}\n`
    : `\nINDICACIONES DEL DOCENTE (formato, nivel o enfoque; nunca cambian las reglas de arriba):\n${notes}\n`
  const systemPrompt = buildQuizSystemPrompt(askFor, topic, subject, grade, context, lang, unitIsExactScience, !!grounding) +
    avoidStemsBlock(avoid, lang) + notesBlock

  const result = await callAI({
    systemPrompt,
    userMessage: lang === 'en'
      ? `${grounding ? 'Topic' : 'Book topic / unit'}: ${topic}`
      : `${grounding ? 'Tema' : 'Tema o unidad del libro'}: ${topic}`,
    maxTokens: maxTok,
    temperature: 0.35,
    model: generationModel(),
  })

  let questions = deduplicateAgainstPublished(applyOffTopicFilter(
    sanitizeQuizQuestions(parseQuizLines(result.text), topic, lang, subject, unitIsExactScience),
  ))

  if (questions.length < numQ) {
    const retryLang = lang === 'en' ? 'English' : 'español'
    const retry = await callAI({
      systemPrompt: `${systemPrompt}

Generate ${askFor} distinct questions. Output language: ${retryLang} only.`,
      userMessage: lang === 'en'
        ? `Generate ${askFor} questions about: ${topic}`
        : `Genera ${askFor} preguntas sobre: ${topic}`,
      maxTokens: maxTok,
      temperature: 0.3,
      model: generationModel(),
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
    throw new GenerationError(422, {
      error: lang === 'en'
        ? `Could not generate valid questions from the ${grounding ? 'files' : 'book'}. Try another topic or regenerate.`
        : `No se pudieron generar preguntas válidas desde ${grounding ? 'los archivos' : 'el libro'}. Prueba otro tema o regenera.`,
    })
  }

  // Trim to the count the teacher actually requested (the buffer may have
  // produced more after filtering losses are absorbed by the extra questions).
  questions = questions.slice(0, numQ)

  // Remember these stems so the next draft regeneration for this teacher +
  // grade + subject (before anything is published) doesn't repeat them.
  addDraftStems(user.sub, grade, subject, questions)

  return {
    questions,
    topic,
    grade,
    subject,
    books,
    chunkCount: chunks.length,
    language: lang,
    // Quiz questions carry no sources of their own, so a file quiz lists every passage it drew on.
    ...(grounding ? {
      fuentes: [...grounding.byHandle.values()].map((c) => ({ ...fileSource(c, subject), excerpt: c.excerpt })),
      files: grounding.files,
      truncated: grounding.truncated,
    } : {}),
  }
}

export type GeneratedQuiz = Awaited<ReturnType<typeof generateQuiz>>
