import { db } from '../../db/runtime'
import type { JWTPayload } from '../../utils/jwt'

/**
 * A student's open work, as the assistant is allowed to see it.
 *
 * Work is open until the student attempts the quiz or submits the assignment.
 * That is the same moment the app already reveals answers (quiz `respuesta`
 * after an attempt, assignment `answer` after a submission). Due dates are not
 * enforced at submit, so a past due date does not close anything.
 */
export interface OpenQuestion {
  /** Position in the stored JSON array, so the server can find this question's answer key later. */
  position: number
  text: string
  options: string[]
}

export interface OpenWorkItem {
  kind: 'quiz' | 'assignment'
  id: string
  title: string
  subject: string
  /** Empty for quizzes, which have no instructions. */
  instructions: string
  questions: OpenQuestion[]
}

/** An open item the student's message is about, and which of its questions. */
export interface OpenWorkMatch {
  item: OpenWorkItem
  /** Indexes into `item.questions`. Every question when the item matched as a whole. */
  questionIndexes: number[]
  reason: 'context' | 'question' | 'item'
}

const MAX_ITEMS_PER_KIND = 50
const MAX_QUESTIONS = 40
const MAX_OPTIONS = 8
const MAX_TEXT = 1000
const MAX_INSTRUCTIONS = 3000

function cleanText(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function pickOptions(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value
    .slice(0, MAX_OPTIONS)
    .map((option) => (typeof option === 'string' || typeof option === 'number' ? String(option).trim().slice(0, 200) : ''))
    .filter(Boolean)
}

/**
 * Parse stored question JSON keeping only the text and the options.
 *
 * Quiz JSON is saved as the teacher sent it, without validation, so it can hold
 * any field. Each allowed field is picked by name and copied into a new object.
 * Nothing is spread, so `respuesta`, `explicacion`, `answer`, `fuentes` or any
 * unknown field never leaves this function.
 */
function pickQuestions(raw: unknown, textField: 'pregunta' | 'text', optionsField: 'opciones' | 'options'): OpenQuestion[] {
  if (typeof raw !== 'string' || !raw) return []
  let parsed: unknown
  try { parsed = JSON.parse(raw) } catch { return [] }
  if (!Array.isArray(parsed)) return []
  const questions: OpenQuestion[] = []
  parsed.slice(0, MAX_QUESTIONS).forEach((entry, position) => {
    if (!entry || typeof entry !== 'object') return
    const record = entry as Record<string, unknown>
    const text = cleanText(record[textField], MAX_TEXT)
    if (text) questions.push({ position, text, options: pickOptions(record[optionsField]) })
  })
  return questions
}

/**
 * Load the student's open quizzes and assignments, scoped to their school,
 * grade and group the same way `/student/work` is.
 *
 * Allow-list: the queries select title, subject, instructions and the question
 * JSON only. `rubric`, `rubric_plan` and `sources` are never selected, and the
 * question JSON is reduced to text and options by `pickQuestions`.
 */
export async function loadOpenWork(user: JWTPayload): Promise<OpenWorkItem[]> {
  if (!user.grade || !user.groupName) return []

  const quizzes = (await db.query(`
    SELECT pq.id, pq.title, pq.subject, pq.questions
    FROM published_quizzes pq
    WHERE pq.school_id = ? AND pq.grade = ? AND pq.group_name = ?
      AND NOT EXISTS (SELECT 1 FROM quiz_attempts qa WHERE qa.quiz_id = pq.id AND qa.student_id = ?)
    ORDER BY pq.created_at DESC, pq.id
    LIMIT ${MAX_ITEMS_PER_KIND}
  `).all(user.schoolId, user.grade, user.groupName, user.sub)) as any[]

  const assignments = (await db.query(`
    SELECT pa.id, pa.title, pa.subject, pa.instructions, pa.questions
    FROM published_assignments pa
    WHERE pa.school_id = ? AND pa.grade = ? AND pa.group_name = ?
      AND NOT EXISTS (SELECT 1 FROM assignment_submissions s WHERE s.assignment_id = pa.id AND s.student_id = ?)
    ORDER BY pa.created_at DESC, pa.id
    LIMIT ${MAX_ITEMS_PER_KIND}
  `).all(user.schoolId, user.grade, user.groupName, user.sub)) as any[]

  return [
    ...quizzes.map((row): OpenWorkItem => ({
      kind: 'quiz',
      id: String(row.id),
      title: cleanText(row.title, 200),
      subject: cleanText(row.subject, 200),
      instructions: '',
      questions: pickQuestions(row.questions, 'pregunta', 'opciones'),
    })),
    ...assignments.map((row): OpenWorkItem => ({
      kind: 'assignment',
      id: String(row.id),
      title: cleanText(row.title, 200),
      subject: cleanText(row.subject, 200),
      instructions: cleanText(row.instructions, MAX_INSTRUCTIONS),
      questions: pickQuestions(row.questions, 'text', 'options'),
    })),
  ]
}

/** `work:<id>` is the chat context an assignment or quiz page sends. Anything else is ignored. */
export function workIdFromContext(contextKey: unknown): string | null {
  if (typeof contextKey !== 'string') return null
  const match = /^work:([a-zA-Z0-9_-]{1,100})$/.exec(contextKey)
  return match ? match[1] : null
}

// ── Matching ─────────────────────────────────────────────────────────────────

/**
 * Lowercase, drop accents and markdown or LaTeX noise, unify minus and
 * multiplication signs, and remove spaces around operators, so "3x − 5 = 20"
 * and "3x-5=20" compare equal. Shared with the leak check.
 */
export function normalizeText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[−‒–—]/g, '-')
    .replace(/[×·]/g, '*')
    .replace(/÷/g, '/')
    .replace(/\\(?:cdot|times)/g, '*')
    .replace(/\\(?:div)/g, '/')
    .replace(/[$\\`_{}#°¿?¡!"“”'‘’]/g, ' ')
    .replace(/\*\*/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s*([=+\-*/^()<>:])\s*/g, '$1')
    .trim()
}

/**
 * Words that say what to do rather than what the question is about. Leaving
 * them in would make "resuelve 2 + 2" overlap with every "Resuelve …" question.
 */
const STOPWORDS = new Set([
  // Spanish function words
  'que', 'cual', 'cuales', 'como', 'cuanto', 'cuanta', 'cuantos', 'cuantas', 'donde', 'cuando', 'quien',
  'por', 'para', 'con', 'sin', 'del', 'las', 'los', 'una', 'uno', 'unos', 'unas', 'este', 'esta', 'estos',
  'estas', 'ese', 'esa', 'eso', 'esto', 'son', 'ser', 'fue', 'hay', 'tiene', 'tienen', 'tengo', 'mas', 'menos',
  'muy', 'pero', 'porque', 'sobre', 'entre', 'desde', 'hasta', 'segun', 'cada', 'todo', 'toda', 'todos',
  'todas', 'otro', 'otra', 'otros', 'otras', 'mismo', 'misma', 'sus', 'mis', 'tus', 'nos', 'les', 'ella',
  'ellos', 'ellas', 'usted', 'ustedes', 'tambien', 'entonces', 'asi', 'aqui', 'estan', 'puede',
  // Requests and task words
  'ayuda', 'ayudame', 'ayudas', 'ayudar', 'explica', 'explicame', 'explicar', 'dime', 'dame', 'puedes',
  'podrias', 'quiero', 'necesito', 'favor', 'hola', 'gracias', 'pregunta', 'respuesta', 'resultado',
  'resolver', 'resuelve', 'resuelvo', 'calcula', 'calcular', 'calculo', 'determina', 'encuentra', 'halla',
  'describe', 'escribe', 'menciona', 'indica', 'selecciona', 'elige', 'responde', 'contesta', 'define', 'ejercicio',
  'problema', 'tarea', 'cuestionario', 'actividad', 'examen', 'valor', 'vale',
  // English
  'the', 'and', 'what', 'how', 'which', 'with', 'for', 'this', 'that', 'are', 'was', 'from', 'please', 'help',
  'solve', 'calculate', 'find', 'explain', 'answer', 'question', 'homework', 'quiz', 'value',
])

/**
 * The distinctive terms of a text: numbers, plus words of 3+ letters that are
 * not stopwords, cut to a 6-letter stem so "triángulos" and "triángulo", or
 * "resuelvo" and "resuelve", count as the same term.
 */
export function terms(text: string): Set<string> {
  const out = new Set<string>()
  const spaced = normalizeText(text).replace(/(\d)([a-z])/g, '$1 $2').replace(/([a-z])(\d)/g, '$1 $2')
  for (const raw of spaced.split(/[^a-z0-9.,]+/)) {
    const token = raw.replace(/^[.,]+|[.,]+$/g, '')
    if (!token) continue
    if (/^\d+(?:[.,]\d+)?$/.test(token)) {
      out.add(token.replace(',', '.'))
      continue
    }
    if (!/^[a-z]+$/.test(token) || token.length < 3 || STOPWORDS.has(token)) continue
    const singular = token.length > 4 && token.endsWith('s') ? token.slice(0, -1) : token
    if (STOPWORDS.has(singular)) continue
    out.add(singular.slice(0, 6))
  }
  return out
}

const isNumber = (term: string) => /^\d/.test(term)

/**
 * Does a message refer to this unit of text (a question, instructions or a title)?
 *
 * - Numbers: the unit has 2+ numbers and the message repeats all of them, e.g.
 *   "47 y 83" for "un triángulo con ángulos de 47° y 83°".
 * - Overlap: 3+ shared terms covering at least 60% of the unit's terms.
 * - Short units: every term of the unit is in the message, at least 2 of them,
 *   and they are at least half of what the message says.
 *
 * A single shared word is never enough, so a general question about triangles
 * does not switch hint mode on just because a triangle quiz is open.
 */
export function refersTo(messageTerms: Set<string>, unitTerms: Set<string>): boolean {
  if (unitTerms.size === 0 || messageTerms.size === 0) return false
  let shared = 0
  for (const term of unitTerms) if (messageTerms.has(term)) shared++
  if (shared < 2) return false

  const numbers = [...unitTerms].filter(isNumber)
  if (numbers.length >= 2 && numbers.every((n) => messageTerms.has(n))) return true
  if (shared >= 3 && shared / unitTerms.size >= 0.6) return true
  return shared === unitTerms.size && shared / messageTerms.size >= 0.5
}

/**
 * Which open work the student is asking about.
 *
 * The current message and each earlier student message are checked on their
 * own, so a follow-up such as "¿y cuál es el resultado?" stays in hint mode
 * after the student pasted the question. A `work:<id>` context always matches
 * its item. The model is not consulted here; it can only add hint mode on top.
 */
export function matchOpenWork(
  input: { prompt: string; history?: Array<{ role: string; text: string }>; workId?: string | null },
  items: OpenWorkItem[],
): OpenWorkMatch[] {
  const messages = [input.prompt, ...(input.history ?? []).filter((m) => m.role === 'user').map((m) => m.text)]
    .filter((text) => typeof text === 'string' && text.trim())
    .map((text) => terms(text))

  const matches: OpenWorkMatch[] = []
  for (const item of items) {
    const all = item.questions.map((_, index) => index)
    if (input.workId && item.id === input.workId) {
      matches.push({ item, questionIndexes: all, reason: 'context' })
      continue
    }
    const questionTerms = item.questions.map((question) => terms(question.text))
    const hit = new Set<number>()
    questionTerms.forEach((unit, index) => {
      if (messages.some((message) => refersTo(message, unit))) hit.add(index)
    })
    if (hit.size) {
      matches.push({ item, questionIndexes: [...hit].sort((a, b) => a - b), reason: 'question' })
      continue
    }
    const wholeItem = [terms(item.title), terms(item.instructions)]
    if (wholeItem.some((unit) => messages.some((message) => refersTo(message, unit)))) {
      matches.push({ item, questionIndexes: all, reason: 'item' })
    }
  }
  return matches
}
