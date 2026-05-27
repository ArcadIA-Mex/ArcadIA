import { callAI } from './openai'

export type AssignmentType = 'comprehension' | 'qa'

export interface AssignmentQuestion {
  text: string
  points?: number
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
    return `Pregunta ${i + 1}${pts}: ${q.text}\nRespuesta: ${ans}`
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

// ── Main grading function (existing assignment submissions) ──────────────────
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
  const submission = parseSubmissionContent(opts.submissionContent, opts.assignmentType)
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
  } catch {
    return {
      score: 0,
      feedback: 'No se pudo interpretar la calificación automática. Revisa manualmente.',
    }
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
