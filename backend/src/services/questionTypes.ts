/**
 * Question-type validation for AI-generated assignments.
 *
 * The generator used to have no notion of question type at all — every
 * question was a bare `{ text, points }`, so a teacher asking for "4 preguntas
 * MCQ" got four open-ended writing prompts instead, because the model had no
 * field to express "this one has options." This module is the schema that was
 * missing, plus the server-side check that a generated mcq/true_false question
 * is actually well-formed before it reaches a student.
 */

export type QuestionType = 'open' | 'short' | 'mcq' | 'true_false' | 'fill_blank'

const VALID_TYPES = new Set<string>(['open', 'short', 'mcq', 'true_false', 'fill_blank'])

export function normalizeQuestionType(raw: unknown): QuestionType {
  const t = String(raw ?? '').trim().toLowerCase()
  return VALID_TYPES.has(t) ? (t as QuestionType) : 'open'
}

export interface RawGeneratedQuestion {
  type?: unknown
  text?: unknown
  points?: unknown
  options?: unknown
  answer?: unknown
  fuentes?: unknown
}

export interface TypedQuestionFields {
  type: QuestionType
  options?: string[]
  answer?: string
}

/**
 * Check a generated question's type-specific fields.
 *
 * Returns `null` when the question is malformed for its declared type — an mcq
 * with three options, an answer that matches none of them, a fill-in-the-blank
 * with no answer. The caller drops the question rather than show a broken one:
 * the same "drop malformed, don't pad with placeholders" rule the quiz pipeline
 * already applies to `parseQuizLines`.
 */
export function validateTypedQuestion(raw: RawGeneratedQuestion): TypedQuestionFields | null {
  const type = normalizeQuestionType(raw.type)

  if (type === 'mcq') {
    const options = Array.isArray(raw.options)
      ? raw.options.map((o) => String(o ?? '').trim()).filter((o) => o.length > 0)
      : []
    if (options.length !== 4) return null

    const answerRaw = String(raw.answer ?? '').trim()
    const match = options.find((o) => o.toLowerCase() === answerRaw.toLowerCase())
    if (!match) return null

    // Use the option's own casing/text as the answer of record, not whatever
    // casing the model echoed back in "answer" — they must be byte-identical
    // for grading and for the exported answer key to find the right letter.
    return { type, options, answer: match }
  }

  if (type === 'true_false') {
    const DEFAULT: [string, string] = ['Verdadero', 'Falso']
    const options = Array.isArray(raw.options) && raw.options.length === 2
      ? (raw.options.map((o) => String(o ?? '').trim()) as [string, string])
      : DEFAULT
    if (!options[0] || !options[1]) return null

    const answerRaw = String(raw.answer ?? '').trim()
    const match = options.find((o) => o.toLowerCase() === answerRaw.toLowerCase())
    if (!match) return null

    return { type, options, answer: match }
  }

  if (type === 'fill_blank') {
    const answer = String(raw.answer ?? '').trim()
    if (!answer) return null
    return { type, answer }
  }

  if (type === 'short') return { type }

  return { type: 'open' }
}

/** Whether a question type is graded by exact match rather than by AI rubric. */
export function isDeterministicType(type: QuestionType): boolean {
  return type === 'mcq' || type === 'true_false'
}
