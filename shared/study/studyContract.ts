import { parseSources, type DraftSource } from '../assessments/draftContract'

/**
 * Mi estudio: study tools a student saves for themselves. Practice quizzes, flashcards and
 * study plans are private to the student. Teachers still see the requests in Monitor as
 * prompt logs, but never the items.
 */

export const STUDY_KINDS = ['practice_quiz', 'flashcards', 'study_plan'] as const
export type StudyKind = typeof STUDY_KINDS[number]

export const STUDY_LIMITS = {
  bytes: 64_000,
  titleChars: 200,
  topicChars: 200,
  subjectChars: 200,
  textChars: 2_000,
  questions: 15,
  minOptions: 2,
  maxOptions: 6,
  optionChars: 500,
  cards: 30,
  goalChars: 500,
  days: 14,
  tasks: 8,
  taskChars: 300,
} as const

/** How many questions or cards one request generates. */
export const STUDY_GENERATION_COUNT = { practice_quiz: 5, flashcards: 8 } as const

/** A textbook passage, the same shape as an assessment draft's sources. Built from the chunk row, never from model output. */
export type StudySource = DraftSource

export interface PracticeQuestion {
  question: string
  options: string[]
  /** The exact text of one option. */
  answer: string
  explanation: string
  sources: StudySource[]
}

export interface PracticeQuizContent {
  version: 1
  /** The assistant action that last changed this item, so a retried edit is applied once. */
  lastActionId?: string
  topic: string
  questions: PracticeQuestion[]
}

export interface Flashcard {
  front: string
  back: string
  sources: StudySource[]
}

export interface FlashcardsContent {
  version: 1
  /** The assistant action that last changed this item, so a retried edit is applied once. */
  lastActionId?: string
  topic: string
  cards: Flashcard[]
}

/**
 * Where a study plan task points, in the style of the assistant's ResourceRef: an id and
 * a type, never a URL. `studyLinkPath` builds the link. Open work contributes only its
 * title and due date, never its questions.
 */
export type StudyLink =
  | { type: 'textbook_section'; subject: string; id: string; title: string }
  | { type: 'student_work'; kind: 'quiz' | 'assignment'; id: string; title: string; dueAt: number | null }

export interface StudyTask {
  text: string
  done: boolean
  link?: StudyLink
}

export interface StudyPlanDay {
  /** 1 for the first day of the plan. */
  day: number
  /** `YYYY-MM-DD`, or null for a plan without dates. */
  date: string | null
  tasks: StudyTask[]
}

export interface StudyPlanContent {
  version: 1
  /** The assistant action that last changed this item, so a retried edit is applied once. */
  lastActionId?: string
  goal: string
  days: StudyPlanDay[]
}

export interface StudyContentByKind {
  practice_quiz: PracticeQuizContent
  flashcards: FlashcardsContent
  study_plan: StudyPlanContent
}
export type StudyContent = StudyContentByKind[StudyKind]

/** The student's last try. Practice quizzes keep the answers, flashcards the cards marked as known. */
export interface StudyAttempt {
  score: number
  total: number
  answers?: Array<string | null>
  known?: number[]
  submittedAt: number
}

interface StudyItemBase {
  id: string
  subject: string
  /** The textbook section the item was made from, if any. */
  sectionId: string | null
  title: string
  revision: number
  lastAttempt: StudyAttempt | null
  createdAt: number
  updatedAt: number
}

export type StudyItem = {
  [K in StudyKind]: StudyItemBase & { kind: K; content: StudyContentByKind[K] }
}[StudyKind]

/** The list leaves out the content and says how many questions, cards or days the item has. */
export type StudyItemSummary = StudyItemBase & { kind: StudyKind; size: number }

export interface StudyListResponse { items: StudyItemSummary[] }

/** Body of `POST /api/student/study`. Needs a section, a topic or both. */
export interface StudyCreateRequest {
  kind: StudyKind
  subject: string
  sectionId?: string | null
  topic?: string
  language?: 'es' | 'en'
}

export interface StudyCreateResponse {
  item: StudyItem
  promptsUsedToday: number
  dailyLimit: number
}

/** Body of `PUT /api/student/study/:id`. The kind never changes. */
export interface StudyUpdate {
  revision: number
  content: StudyContent
  title?: string
}

/** Body of `POST /api/student/study/:id/attempt`: `answers` for a practice quiz, `known` card indexes for flashcards. */
export interface StudyAttemptRequest {
  answers?: Array<string | null>
  known?: number[]
}

export const isStudyKind = (value: unknown): value is StudyKind =>
  typeof value === 'string' && (STUDY_KINDS as readonly string[]).includes(value)

/** The screen for a study plan link. */
export function studyLinkPath(link: StudyLink): string {
  if (link.type === 'textbook_section') {
    return `/estudiante/materias/${encodeURIComponent(link.subject)}/seccion/${encodeURIComponent(link.id)}`
  }
  return `/estudiante/trabajo/${link.kind === 'quiz' ? 'quiz' : 'tarea'}/${encodeURIComponent(link.id)}`
}

/** The study item's own screen. */
export const studyItemPath = (id: string) => `/estudiante/estudio/${encodeURIComponent(id)}`

/** How many questions, cards or days an item has. */
export function studySize(kind: StudyKind, content: StudyContent): number {
  if (kind === 'practice_quiz') return (content as PracticeQuizContent).questions.length
  if (kind === 'flashcards') return (content as FlashcardsContent).cards.length
  return (content as StudyPlanContent).days.length
}

/** Practice answers are scored like quizzes: a trimmed, case-insensitive match. */
export const answerKey = (value: string) => value.trim().toLowerCase()

// ── Validators ───────────────────────────────────────────────────────────────

type JsonObject = Record<string, unknown>
const object = (value: unknown): JsonObject | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as JsonObject : null

/** Trimmed text within `max` characters, or null. Empty text only when `allowEmpty`. */
function text(value: unknown, max: number, allowEmpty = false): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (trimmed.length > max || (!allowEmpty && !trimmed)) return null
  return trimmed
}

const lastAction = (content: JsonObject) =>
  typeof content.lastActionId === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(content.lastActionId) ? { lastActionId: content.lastActionId } : {}

function list<T>(value: unknown, min: number, max: number, parse: (item: unknown, index: number) => T | null): T[] | null {
  if (!Array.isArray(value) || value.length < min || value.length > max) return null
  const out: T[] = []
  for (const [index, item] of value.entries()) {
    const parsed = parse(item, index)
    if (parsed === null) return null
    out.push(parsed)
  }
  return out
}

function parsePracticeQuestion(value: unknown): PracticeQuestion | null {
  const question = object(value)
  if (!question) return null
  const stem = text(question.question, STUDY_LIMITS.textChars)
  const options = list(question.options, STUDY_LIMITS.minOptions, STUDY_LIMITS.maxOptions, option => text(option, STUDY_LIMITS.optionChars))
  const answer = text(question.answer, STUDY_LIMITS.optionChars)
  const explanation = text(question.explanation ?? '', STUDY_LIMITS.textChars, true)
  const sources = parseSources(question.sources ?? [])
  if (stem === null || !options || answer === null || explanation === null || !sources) return null
  if (new Set(options.map(answerKey)).size !== options.length) return null
  // The answer is rewritten to the exact text of the option it matches.
  const match = options.find(option => answerKey(option) === answerKey(answer))
  if (!match) return null
  return { question: stem, options, answer: match, explanation, sources }
}

export function parsePracticeQuizContent(value: unknown): PracticeQuizContent | null {
  const content = object(value)
  if (!content || content.version !== 1) return null
  const topic = text(content.topic ?? '', STUDY_LIMITS.topicChars, true)
  const questions = list(content.questions, 1, STUDY_LIMITS.questions, parsePracticeQuestion)
  if (topic === null || !questions) return null
  return { version: 1, topic, questions, ...lastAction(content) }
}

function parseFlashcard(value: unknown): Flashcard | null {
  const card = object(value)
  if (!card) return null
  const front = text(card.front, STUDY_LIMITS.textChars)
  const back = text(card.back, STUDY_LIMITS.textChars)
  const sources = parseSources(card.sources ?? [])
  if (front === null || back === null || !sources) return null
  return { front, back, sources }
}

export function parseFlashcardsContent(value: unknown): FlashcardsContent | null {
  const content = object(value)
  if (!content || content.version !== 1) return null
  const topic = text(content.topic ?? '', STUDY_LIMITS.topicChars, true)
  const cards = list(content.cards, 1, STUDY_LIMITS.cards, parseFlashcard)
  if (topic === null || !cards) return null
  return { version: 1, topic, cards, ...lastAction(content) }
}

/** A real calendar day written as `YYYY-MM-DD`. */
export function isStudyDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

/** Ids come from our own tables; anything with a slash or whitespace is not one of them. */
const ID_PATTERN = /^[^/\\\s]{1,200}$/

export function parseStudyLink(value: unknown): StudyLink | null {
  const link = object(value)
  if (!link || typeof link.id !== 'string' || !ID_PATTERN.test(link.id)) return null
  const title = text(link.title, STUDY_LIMITS.titleChars)
  if (title === null) return null
  if (link.type === 'textbook_section') {
    const subject = text(link.subject, STUDY_LIMITS.subjectChars)
    return subject === null ? null : { type: 'textbook_section', subject, id: link.id, title }
  }
  if (link.type === 'student_work') {
    if (link.kind !== 'quiz' && link.kind !== 'assignment') return null
    const dueAt = link.dueAt ?? null
    if (dueAt !== null && !(Number.isInteger(dueAt) && (dueAt as number) > 0)) return null
    return { type: 'student_work', kind: link.kind, id: link.id, title, dueAt: dueAt as number | null }
  }
  return null
}

function parseStudyTask(value: unknown): StudyTask | null {
  const task = object(value)
  if (!task || typeof task.done !== 'boolean') return null
  const taskText = text(task.text, STUDY_LIMITS.taskChars)
  if (taskText === null) return null
  if (task.link === undefined || task.link === null) return { text: taskText, done: task.done }
  const link = parseStudyLink(task.link)
  return link ? { text: taskText, done: task.done, link } : null
}

function parseStudyPlanDay(value: unknown, index: number): StudyPlanDay | null {
  const day = object(value)
  if (!day || day.day !== index + 1) return null
  const date = day.date ?? null
  if (date !== null && !isStudyDate(date)) return null
  const tasks = list(day.tasks, 1, STUDY_LIMITS.tasks, parseStudyTask)
  return tasks ? { day: index + 1, date: date as string | null, tasks } : null
}

export function parseStudyPlanContent(value: unknown): StudyPlanContent | null {
  const content = object(value)
  if (!content || content.version !== 1) return null
  const goal = text(content.goal, STUDY_LIMITS.goalChars)
  const days = list(content.days, 1, STUDY_LIMITS.days, parseStudyPlanDay)
  if (goal === null || !days) return null
  return { version: 1, goal, days, ...lastAction(content) }
}

/**
 * Checks untrusted content for a kind and returns a trimmed copy with only the known
 * fields, or null.
 */
export function parseStudyContent<K extends StudyKind>(kind: K, value: unknown): StudyContentByKind[K] | null
export function parseStudyContent(kind: StudyKind, value: unknown): StudyContent | null {
  if (kind === 'practice_quiz') return parsePracticeQuizContent(value)
  if (kind === 'flashcards') return parseFlashcardsContent(value)
  if (kind === 'study_plan') return parseStudyPlanContent(value)
  return null
}

/**
 * Scores an attempt against the item. Null when the body doesn't fit the item: a practice
 * quiz needs one answer (or null) per question, flashcards need distinct card indexes, and
 * study plans have no attempts.
 */
export function scoreStudyAttempt(item: Pick<StudyItem, 'kind' | 'content'>, body: unknown): Omit<StudyAttempt, 'submittedAt'> | null {
  const input = object(body)
  if (!input) return null
  if (item.kind === 'practice_quiz') {
    const { questions } = item.content as PracticeQuizContent
    const answers = input.answers
    if (!Array.isArray(answers) || answers.length !== questions.length) return null
    if (!answers.every(answer => answer === null || (typeof answer === 'string' && answer.length <= STUDY_LIMITS.optionChars))) return null
    const given = answers as Array<string | null>
    const score = questions.filter((question, i) => given[i] !== null && answerKey(given[i]!) === answerKey(question.answer)).length
    return { score, total: questions.length, answers: given }
  }
  if (item.kind === 'flashcards') {
    const { cards } = item.content as FlashcardsContent
    const known = input.known
    if (!Array.isArray(known) || !known.every(i => Number.isInteger(i) && i >= 0 && i < cards.length)) return null
    if (new Set(known).size !== known.length) return null
    const sorted = [...(known as number[])].sort((a, b) => a - b)
    return { score: sorted.length, total: cards.length, known: sorted }
  }
  return null
}

/** Checks a stored attempt, for reading `last_attempt_json` back. */
export function parseStudyAttempt(value: unknown): StudyAttempt | null {
  const attempt = object(value)
  if (!attempt) return null
  const { score, total, submittedAt } = attempt
  if (![score, total, submittedAt].every(n => Number.isInteger(n) && (n as number) >= 0)) return null
  const out: StudyAttempt = { score: score as number, total: total as number, submittedAt: submittedAt as number }
  if (Array.isArray(attempt.answers)) out.answers = attempt.answers.map(a => (typeof a === 'string' ? a : null))
  if (Array.isArray(attempt.known)) out.known = attempt.known.filter((i): i is number => Number.isInteger(i))
  return out
}
