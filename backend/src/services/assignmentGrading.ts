import { callAI } from './openai'
import { isDeterministicType, normalizeQuestionType, type QuestionType } from './questionTypes'

export type AssignmentType = 'comprehension' | 'qa' | 'upload'

export interface AssignmentQuestion {
  text: string
  points?: number
  type?: QuestionType
  options?: string[]
  /** The correct option (mcq/true_false) or expected text (fill_blank). */
  answer?: string
}

export interface QASubmission {
  answers: string[]
}

export function parseQuestions(raw: string | null): AssignmentQuestion[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .map((q) => ({
        text: String(q?.text ?? q?.pregunta ?? '').trim(),
        points: Number(q?.points) || undefined,
        type: normalizeQuestionType(q?.type),
        options: Array.isArray(q?.options) ? q.options.map((o: unknown) => String(o ?? '')) : undefined,
        answer: q?.answer != null ? String(q.answer) : undefined,
      }))
      .filter((q) => q.text.length > 0)
  } catch {
    return []
  }
}

export function parseSubmissionContent(
  content: string,
  assignmentType: AssignmentType,
): string | QASubmission {
  if (assignmentType !== 'qa') return content
  try {
    const parsed = JSON.parse(content)
    if (parsed && Array.isArray(parsed.answers)) {
      return { answers: parsed.answers.map((a: unknown) => String(a ?? '')) }
    }
  } catch { /* legacy plain text */ }
  return { answers: [content] }
}

export function isLanguageSubject(subject: string): boolean {
  const s = subject.toLowerCase()
  return /ingl[eé]s|english|espa[nñ]ol|spanish|lengua|language|lectura|comprensi[oó]n/.test(s)
}

export function defaultAssignmentType(subject: string): AssignmentType {
  return isLanguageSubject(subject) ? 'comprehension' : 'qa'
}

function formatAnswersForPrompt(
  questions: AssignmentQuestion[],
  submission: string | QASubmission,
  instructions: string,
): string {
  if (typeof submission === 'string') {
    return `Instrucciones de la tarea:\n${instructions}\n\nRespuesta del alumno:\n${submission}`
  }
  const lines = questions.map((q, i) => {
    const ans = submission.answers[i]?.trim() || '(sin respuesta)'
    const pts = q.points ? ` [${q.points} pts]` : ''
    // fill_blank has one exact expected answer, but Spanish phrasing varies
    // (accents, articles) — give it to the grader as a hint to accept
    // reasonable variants, rather than grading it by brittle string equality.
    const hint = q.type === 'fill_blank' && q.answer
      ? `\nRespuesta esperada: ${q.answer} (acepta variantes razonables de redacción)`
      : ''
    return `Pregunta ${i + 1}${pts}: ${q.text}\nRespuesta: ${ans}${hint}`
  })
  return `Instrucciones:\n${instructions}\n\n${lines.join('\n\n')}`
}

export interface QuestionScore {
  question: string
  score: number
  maxPoints: number
  feedback: string
}

export interface AIGradeResult {
  score: number
  feedback: string
  questionBreakdown?: QuestionScore[]
}

// ── Per-question grading system prompt ──────────────────────────────────────
function buildPerQuestionSystemPrompt(maxScore: number, subject: string): string {
  return `Eres un evaluador de secundaria en México para la materia de ${subject}.

REGLAS OBLIGATORIAS — LÉELAS TODAS ANTES DE CALIFICAR:
1. Califica ÚNICAMENTE según la rúbrica del maestro. Nunca inventes criterios propios.
2. Aplica CADA instrucción del maestro al pie de la letra: si dice "descuenta X", descuenta; si dice "suma X cuando…", suma.
3. Para tareas Q&A: califica cada pregunta por separado con su puntaje parcial antes de sumar.
4. Si la respuesta a una pregunta está en blanco o es solo "no sé / no recuerdo", asigna 0 en esa pregunta.
5. Si una respuesta es parcialmente correcta, aplica el porcentaje de logro indicado en la rúbrica.
6. El puntaje final DEBE ser entero, entre 0 y ${maxScore}. No puede exceder ${maxScore}.
7. El feedback debe citar textualmente el criterio de la rúbrica que se cumplió o no cumplió.
8. Responde SOLO con JSON válido, sin markdown ni texto extra:
{
  "score": <entero 0-${maxScore}>,
  "feedback": "<comentario general en español para el alumno, 2-4 oraciones>",
  "question_breakdown": [
    {
      "question": "<texto breve de la pregunta>",
      "score": <puntaje otorgado>,
      "max_points": <puntaje máximo de esta pregunta>,
      "feedback": "<razón específica basada en la rúbrica>"
    }
  ]
}`
}

function buildStandardSystemPrompt(maxScore: number, subject: string): string {
  return `Eres un evaluador de secundaria en México para la materia de ${subject}.

REGLAS OBLIGATORIAS:
1. Califica ÚNICAMENTE con la rúbrica del maestro. No inventes criterios ni ponderaciones.
2. Aplica CADA instrucción de la rúbrica al pie de la letra: si dice "descuenta X", hazlo; si dice "ignora Y", ignóralo.
3. Justifica la puntuación en el feedback citando los criterios de la rúbrica.
4. El puntaje final (score) debe ser un entero entre 0 y ${maxScore}, sin exceder el máximo.
5. Si la respuesta no cumple un criterio, asigna 0 en esa parte según la rúbrica.
6. Responde SOLO con JSON válido, sin markdown:
{"score": <entero 0-${maxScore}>, "feedback": "<comentario en español citando criterios de la rúbrica>"}`
}

// ── Rubric grading (one AI call over one submission) ─────────────────────────
async function gradeWithRubric(opts: {
  assignmentType: AssignmentType
  instructions: string
  questions: AssignmentQuestion[]
  submission: string | QASubmission
  rubric: string
  maxScore: number
  subject: string
  studentName: string
}): Promise<AIGradeResult> {
  const submission = opts.submission
  const studentBlock = formatAnswersForPrompt(opts.questions, submission, opts.instructions)
  const isQA = opts.assignmentType === 'qa' && opts.questions.length > 0

  const systemPrompt = isQA
    ? buildPerQuestionSystemPrompt(opts.maxScore, opts.subject)
    : buildStandardSystemPrompt(opts.maxScore, opts.subject)

  const userMessage = `=== RÚBRICA DEL MAESTRO (única fuente de evaluación, máximo ${opts.maxScore} pts) ===
${opts.rubric}
=== FIN RÚBRICA ===

Alumno: ${opts.studentName}

${studentBlock}

IMPORTANTE: Aplica TODAS las instrucciones de la rúbrica. No omitas ningún criterio. Evalúa ahora.`

  const { text } = await callAI({
    systemPrompt,
    userMessage,
    maxTokens: isQA ? 1000 : 600,
    temperature: 0.1,
  })

  try {
    const match = text.match(/\{[\s\S]*\}/)
    const parsed = JSON.parse(match?.[0] ?? text)
    const score = Math.min(opts.maxScore, Math.max(0, Math.round(Number(parsed.score) || 0)))
    const feedback = String(parsed.feedback ?? '').trim() || 'Sin comentarios adicionales.'

    const questionBreakdown: QuestionScore[] | undefined =
      isQA && Array.isArray(parsed.question_breakdown)
        ? parsed.question_breakdown.map((q: any) => ({
            question: String(q.question ?? '').trim(),
            score: Math.max(0, Number(q.score) || 0),
            maxPoints: Math.max(0, Number(q.max_points) || 0),
            feedback: String(q.feedback ?? '').trim(),
          }))
        : undefined

    return { score, feedback, questionBreakdown }
  } catch (err) {
    // Throw rather than returning a zero. A zero here is indistinguishable from
    // a genuinely bad submission: it flows into the same UPDATE and, once the
    // teacher publishes, becomes a real 0 on a student's record for what was
    // only ever an unparseable model response. The caller records the failure
    // and leaves the submission for manual grading.
    throw new Error(
      `No se pudo interpretar la calificación de la IA: ${err instanceof Error ? err.message : String(err)}`,
    )
  }
}

// ── Main grading function (existing assignment submissions) ──────────────────
/**
 * Grade a submission, splitting by question type.
 *
 * mcq/true_false are checked deterministically: the student's answer is the
 * exact text of the option they picked, so comparing it to the stored correct
 * option is not an approximation of correctness, it IS correctness — routing
 * these through an AI rubric call would add cost and a real chance of the
 * model misjudging an objectively right-or-wrong answer. Open, short and
 * fill_blank questions go through the AI, and only for their own points.
 */
export async function gradeSubmissionWithAI(opts: {
  assignmentType: AssignmentType
  instructions: string
  questions: AssignmentQuestion[]
  rubric: string
  maxScore: number
  submissionContent: string
  subject: string
  studentName: string
}): Promise<AIGradeResult> {
  if (opts.assignmentType === 'upload' && !opts.rubric.trim()) throw new Error('File submissions require a teacher rubric')
  const submission = parseSubmissionContent(opts.submissionContent, opts.assignmentType)
  const isQA = opts.assignmentType === 'qa' && opts.questions.length > 0

  if (!isQA || typeof submission === 'string') {
    return gradeWithRubric({ ...opts, submission })
  }

  const answers = submission.answers
  const breakdown: Array<QuestionScore | null> = new Array(opts.questions.length).fill(null)
  const aiIndices: number[] = []
  let deterministicEarned = 0
  let deterministicMax = 0

  opts.questions.forEach((q, i) => {
    const type = normalizeQuestionType(q.type)
    if (!isDeterministicType(type)) {
      aiIndices.push(i)
      return
    }
    const pts = q.points ?? 0
    deterministicMax += pts
    const given = (answers[i] ?? '').trim().toLowerCase()
    const correct = (q.answer ?? '').trim().toLowerCase()
    const isCorrect = given.length > 0 && correct.length > 0 && given === correct
    const earned = isCorrect ? pts : 0
    deterministicEarned += earned
    breakdown[i] = {
      question: q.text,
      score: earned,
      maxPoints: pts,
      feedback: isCorrect
        ? 'Respuesta correcta.'
        : `Respuesta incorrecta. La opción correcta era: "${q.answer ?? ''}".`,
    }
  })

  // Every question was mcq/true_false — no AI call needed, and none is made.
  if (aiIndices.length === 0) {
    const score = Math.min(opts.maxScore, deterministicEarned)
    return {
      score,
      feedback: score === deterministicMax
        ? '¡Excelente! Respondiste correctamente todas las preguntas.'
        : `Obtuviste ${deterministicEarned} de ${deterministicMax} puntos en las preguntas de opción múltiple / verdadero-falso.`,
      questionBreakdown: breakdown.filter((b): b is QuestionScore => b !== null),
    }
  }

  const aiQuestions = aiIndices.map((i) => opts.questions[i])
  const aiSubmission: QASubmission = { answers: aiIndices.map((i) => answers[i] ?? '') }
  const aiMaxScore = aiQuestions.reduce((sum, q) => sum + (q.points ?? 0), 0) || Math.max(1, opts.maxScore - deterministicMax)

  const aiResult = await gradeWithRubric({
    assignmentType: 'qa',
    instructions: opts.instructions,
    questions: aiQuestions,
    submission: aiSubmission,
    rubric: opts.rubric,
    maxScore: aiMaxScore,
    subject: opts.subject,
    studentName: opts.studentName,
  })

  // Reinsert the AI's per-question results at their original positions, so the
  // breakdown reads in the order the student saw the questions — not
  // deterministic-first-then-AI.
  aiIndices.forEach((originalIdx, j) => {
    const item = aiResult.questionBreakdown?.[j]
    breakdown[originalIdx] = item ?? {
      question: aiQuestions[j].text,
      score: 0,
      maxPoints: aiQuestions[j].points ?? 0,
      feedback: '',
    }
  })

  const finalScore = Math.min(opts.maxScore, Math.max(0, deterministicEarned + aiResult.score))
  const combinedFeedback = deterministicMax > 0
    ? `${aiResult.feedback}\n\nPreguntas de opción múltiple / verdadero-falso: ${deterministicEarned}/${deterministicMax} pts.`
    : aiResult.feedback

  return {
    score: finalScore,
    feedback: combinedFeedback,
    questionBreakdown: breakdown.filter((b): b is QuestionScore => b !== null),
  }
}

// ── Bulk document grading (uploaded free-form documents) ────────────────────

export interface BulkDocumentGradeResult {
  score: number
  percentage: number
  feedback: string
  questionBreakdown?: QuestionScore[]
}

/**
 * Grade a free-form document (uploaded by teacher, not an Arcadia submission)
 * against an assignment's structure and rubric.
 */
export async function gradeDocumentWithAI(opts: {
  /** Assignment title / topic for context */
  assignmentTitle: string
  /** Original assignment instructions seen by students */
  assignmentInstructions: string
  /** Structured questions (if Q&A assignment) */
  questions: AssignmentQuestion[]
  /** Teacher's grading criteria / rubric */
  rubric: string
  /** Maximum possible score */
  maxScore: number
  /** Extracted plain-text content of the uploaded document */
  documentText: string
  /** Subject name for context */
  subject: string
  /** Student identifier (name or filename) */
  studentIdentifier: string
}): Promise<BulkDocumentGradeResult> {
  const isQA = opts.questions.length > 0
  const systemPrompt = isQA
    ? buildPerQuestionSystemPrompt(opts.maxScore, opts.subject)
    : buildStandardSystemPrompt(opts.maxScore, opts.subject)

  // Build the document context
  let docContext = `=== INSTRUCCIONES DE LA TAREA ===\nTítulo: ${opts.assignmentTitle}\n${opts.assignmentInstructions}\n=== FIN INSTRUCCIONES ===\n\n`

  if (isQA) {
    docContext += `=== PREGUNTAS DE LA TAREA ===\n`
    docContext += opts.questions.map((q, i) => {
      const pts = q.points ? ` [${q.points} pts]` : ''
      return `Pregunta ${i + 1}${pts}: ${q.text}`
    }).join('\n')
    docContext += `\n=== FIN PREGUNTAS ===\n\n`
    docContext += `NOTA: El documento del alumno puede NO tener las respuestas numeradas igual que las preguntas. Intenta emparejar el contenido del documento con cada pregunta de manera inteligente.\n\n`
  }

  docContext += `=== DOCUMENTO DEL ALUMNO: ${opts.studentIdentifier} ===\n${opts.documentText}\n=== FIN DOCUMENTO ===`

  const userMessage = `=== RÚBRICA DEL MAESTRO (máximo ${opts.maxScore} pts) ===
${opts.rubric}
=== FIN RÚBRICA ===

Alumno/Documento: ${opts.studentIdentifier}

${docContext}

IMPORTANTE:
- Aplica TODAS las instrucciones de la rúbrica sin omitir ninguna.
- Si el documento no responde una pregunta, asigna 0 en esa pregunta.
- Si el contenido es irrelevante al tema, aplica penalización según la rúbrica.
- Evalúa ahora.`

  const { text } = await callAI({
    systemPrompt,
    userMessage,
    maxTokens: isQA ? 1200 : 700,
    temperature: 0.1,
  })

  try {
    const match = text.match(/\{[\s\S]*\}/)
    const parsed = JSON.parse(match?.[0] ?? text)
    const score = Math.min(opts.maxScore, Math.max(0, Math.round(Number(parsed.score) || 0)))
    const feedback = String(parsed.feedback ?? '').trim() || 'Sin comentarios adicionales.'
    const percentage = Math.round((score / opts.maxScore) * 100)

    const questionBreakdown: QuestionScore[] | undefined =
      isQA && Array.isArray(parsed.question_breakdown)
        ? parsed.question_breakdown.map((q: any) => ({
            question: String(q.question ?? '').trim(),
            score: Math.max(0, Number(q.score) || 0),
            maxPoints: Math.max(0, Number(q.max_points) || 0),
            feedback: String(q.feedback ?? '').trim(),
          }))
        : undefined

    return { score, percentage, feedback, questionBreakdown }
  } catch {
    return {
      score: 0,
      percentage: 0,
      feedback: 'No se pudo interpretar la calificación automática. Revisa manualmente.',
    }
  }
}
