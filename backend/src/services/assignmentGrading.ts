import { callAI } from './openai'

export type AssignmentType = 'comprehension' | 'qa'

export interface AssignmentQuestion {
  text: string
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
      .map((q) => ({ text: String(q?.text ?? q?.pregunta ?? '').trim() }))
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
    return `Pregunta ${i + 1}: ${q.text}\nRespuesta: ${ans}`
  })
  return `Instrucciones:\n${instructions}\n\n${lines.join('\n\n')}`
}

export interface AIGradeResult {
  score: number
  feedback: string
}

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

  const systemPrompt = `Eres un evaluador de secundaria en México para ${opts.subject}.
REGLAS OBLIGATORIAS:
1. Califica ÚNICAMENTE con la rúbrica del maestro que aparece abajo. No inventes criterios ni ponderaciones.
2. Aplica cada criterio de la rúbrica de forma estricta y justifica la puntuación en el feedback.
3. La suma de puntos debe respetar los pesos o rangos indicados en la rúbrica.
4. El puntaje final (score) debe ser un entero entre 0 y ${opts.maxScore}, sin exceder el máximo.
5. Si la respuesta no cumple un criterio, asigna 0 en esa parte según la rúbrica.
6. Responde SOLO con JSON válido, sin markdown:
{"score": <entero 0-${opts.maxScore}>, "feedback": "<comentario en español citando criterios de la rúbrica>"}`

  const userMessage = `=== RÚBRICA DEL MAESTRO (única fuente de evaluación, máximo ${opts.maxScore} pts) ===
${opts.rubric}
=== FIN RÚBRICA ===

Alumno: ${opts.studentName}

${studentBlock}

Evalúa ahora aplicando la rúbrica al pie de la letra.`

  const { text } = await callAI({
    systemPrompt,
    userMessage,
    maxTokens: 600,
    temperature: 0.1,
  })

  try {
    const match = text.match(/\{[\s\S]*\}/)
    const parsed = JSON.parse(match?.[0] ?? text)
    const score = Math.min(opts.maxScore, Math.max(0, Math.round(Number(parsed.score) || 0)))
    const feedback = String(parsed.feedback ?? '').trim() || 'Sin comentarios adicionales.'
    return { score, feedback }
  } catch {
    return {
      score: 0,
      feedback: 'No se pudo interpretar la calificación automática. Revisa manualmente.',
    }
  }
}
