/** Multiple choice quiz questions as teachers publish them and students answer them. */
export interface QuizQuestion {
  pregunta: string
  opciones: string[]
  respuesta: string
  explicacion: string
}

export const QUIZ_LIMITS = {
  minQuestions: 1,
  maxQuestions: 30,
  minOptions: 2,
  maxOptions: 6,
  questionChars: 2000,
  optionChars: 500,
  explanationChars: 4000,
} as const

/** How many questions one generation request can ask for. Publishing allows more so a quiz can grow. */
export const QUIZ_GENERATION_COUNT = { min: 3, max: 10 } as const

export type QuizQuestionProblem = 'count' | 'shape' | 'question' | 'options' | 'answer' | 'explanation'

export type QuizQuestionsResult =
  | { ok: true; questions: QuizQuestion[] }
  | { ok: false; problem: QuizQuestionProblem; index: number | null }

/** Students are graded by a trimmed, case-insensitive match, so options are compared the same way. */
const answerKey = (value: string) => value.trim().toLowerCase()

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null
}

function fail(problem: QuizQuestionProblem, index: number | null): QuizQuestionsResult {
  return { ok: false, problem, index }
}

/**
 * Checks untrusted quiz questions and returns trimmed copies with only the known fields.
 * The answer is rewritten to the exact text of the option it matches.
 */
export function validateQuizQuestions(value: unknown): QuizQuestionsResult {
  if (!Array.isArray(value) || value.length < QUIZ_LIMITS.minQuestions || value.length > QUIZ_LIMITS.maxQuestions) {
    return fail('count', null)
  }
  const questions: QuizQuestion[] = []
  for (const [index, item] of value.entries()) {
    const question = record(item)
    if (!question || typeof question.pregunta !== 'string' || !Array.isArray(question.opciones) || typeof question.respuesta !== 'string') {
      return fail('shape', index)
    }
    const pregunta = question.pregunta.trim()
    if (!pregunta || pregunta.length > QUIZ_LIMITS.questionChars) return fail('question', index)

    if (question.opciones.length < QUIZ_LIMITS.minOptions || question.opciones.length > QUIZ_LIMITS.maxOptions) return fail('options', index)
    const opciones: string[] = []
    const seen = new Set<string>()
    for (const option of question.opciones) {
      if (typeof option !== 'string') return fail('options', index)
      const text = option.trim()
      if (!text || text.length > QUIZ_LIMITS.optionChars || seen.has(answerKey(text))) return fail('options', index)
      seen.add(answerKey(text))
      opciones.push(text)
    }

    const given = answerKey(question.respuesta)
    const respuesta = opciones.find(option => answerKey(option) === given)
    if (!respuesta) return fail('answer', index)

    if (question.explicacion !== undefined && typeof question.explicacion !== 'string') return fail('explanation', index)
    const explicacion = (question.explicacion ?? '').trim()
    if (explicacion.length > QUIZ_LIMITS.explanationChars) return fail('explanation', index)

    questions.push({ pregunta, opciones, respuesta, explicacion })
  }
  return { ok: true, questions }
}
