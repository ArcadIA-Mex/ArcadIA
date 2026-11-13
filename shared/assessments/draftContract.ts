import type { QuestionType } from './questionTypes'
import type { QuizQuestion } from './quizQuestions'

/**
 * Unpublished assessments. The assistant creates them and the creation wizards open them;
 * nothing reaches students until the teacher publishes through the normal publish endpoints.
 * Fields use the wizard's names so a draft prefills the wizard without conversion.
 */

export const DRAFT_KINDS = ['tarea', 'asignacion', 'cuestionario', 'examen'] as const
export type DraftKind = typeof DRAFT_KINDS[number]
export type DraftStatus = 'draft' | 'published' | 'discarded'
export type DraftOrigin = 'assistant' | 'wizard'
export type PublishedKind = 'assignment' | 'quiz'

/** Tareas and asignaciones publish as assignments; cuestionarios and exámenes as quizzes. */
export function publishedKindOf(kind: DraftKind): PublishedKind {
  return kind === 'tarea' || kind === 'asignacion' ? 'assignment' : 'quiz'
}

export const DRAFT_LIMITS = {
  bytes: 256_000,
  titleChars: 200,
  instructionsChars: 20_000,
  assignmentQuestions: 40,
  quizQuestions: 30,
  textChars: 4_000,
  rubricChars: 30_000,
  optionChars: 500,
  options: 10,
  sources: 20,
} as const

/** A textbook passage or, later, a teacher file a question came from. */
export interface DraftSource {
  chunkId?: string
  libro?: string
  materia?: string
  pagina?: number | null
  excerpt?: string
  fileId?: string
}

export interface DraftAssignmentQuestion {
  type: QuestionType
  text: string
  points: number
  options?: string[]
  answer?: string
  fuentes?: DraftSource[]
}

/** How the content was generated, so a follow-up such as "add five questions" keeps the same source. */
export interface DraftGeneration {
  prompt?: string
  topic?: string
  unitId?: string | null
  fileIds?: string[]
  questionTypes?: QuestionType[]
  questionCount?: number
  language?: 'es' | 'en'
  /** The assistant action that last changed the draft, so retrying that edit doesn't apply it twice. */
  lastActionId?: string
}

export interface AssignmentDraftContent {
  version: 1
  title: string
  instructions: string
  assignmentType: 'qa' | 'comprehension' | 'upload'
  maxScore: number
  /** Unix seconds, like `published_assignments.due_at`. */
  dueAt: number | null
  unitId: string | null
  questions: DraftAssignmentQuestion[]
  fuentes: DraftSource[]
  /** The teacher's grading criteria, the same text the publish route takes as `rubric`. */
  rubric?: string
  generation?: DraftGeneration
}

/** Questions may be incomplete while a teacher edits; publishing checks them with validateQuizQuestions. */
export interface QuizDraftContent {
  version: 1
  title: string
  questions: QuizQuestion[]
  /** Reserved for exámenes. */
  timeLimitMinutes: number | null
  generation?: DraftGeneration
}

export type DraftContent = AssignmentDraftContent | QuizDraftContent

export interface AssessmentDraft {
  id: string
  kind: DraftKind
  classId: string
  status: DraftStatus
  origin: DraftOrigin
  revision: number
  title: string
  content: DraftContent
  createdAt: number
  updatedAt: number
  published: { kind: PublishedKind; id: string } | null
}

export interface DraftListResponse { drafts: AssessmentDraft[] }

const QUESTION_TYPES = new Set<string>(['open', 'short', 'mcq', 'true_false', 'fill_blank'])
const ASSIGNMENT_TYPES = new Set<string>(['qa', 'comprehension', 'upload'])

type JsonObject = Record<string, unknown>
const object = (value: unknown): JsonObject | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as JsonObject : null
const text = (value: unknown, max: number): string | null =>
  typeof value === 'string' && value.length <= max ? value : null
const optionalText = (value: unknown, max: number): string | undefined | null =>
  value === undefined ? undefined : text(value, max)
const texts = (value: unknown, maxItems: number, maxChars: number): string[] | null =>
  Array.isArray(value) && value.length <= maxItems && value.every(item => typeof item === 'string' && item.length <= maxChars)
    ? value as string[] : null

/** Checks a list of sources from untrusted JSON and returns copies with only the known fields. */
export function parseSources(value: unknown): DraftSource[] | null {
  if (!Array.isArray(value) || value.length > DRAFT_LIMITS.sources) return null
  const sources: DraftSource[] = []
  for (const item of value) {
    const source = object(item)
    if (!source) return null
    const parsed: DraftSource = {}
    for (const key of ['chunkId', 'libro', 'materia', 'excerpt', 'fileId'] as const) {
      if (source[key] === undefined) continue
      const value = text(source[key], DRAFT_LIMITS.textChars)
      if (value === null) return null
      parsed[key] = value
    }
    if (source.pagina !== undefined) {
      if (source.pagina !== null && !(typeof source.pagina === 'number' && Number.isFinite(source.pagina))) return null
      parsed.pagina = source.pagina as number | null
    }
    sources.push(parsed)
  }
  return sources
}

function parseGeneration(value: unknown): DraftGeneration | null | undefined {
  if (value === undefined) return undefined
  const generation = object(value)
  if (!generation) return null
  const parsed: DraftGeneration = {}
  for (const key of ['prompt', 'topic'] as const) {
    const value = optionalText(generation[key], DRAFT_LIMITS.instructionsChars)
    if (value === null) return null
    if (value !== undefined) parsed[key] = value
  }
  if (generation.unitId !== undefined) {
    if (generation.unitId !== null && text(generation.unitId, 200) === null) return null
    parsed.unitId = generation.unitId as string | null
  }
  if (generation.fileIds !== undefined) {
    const fileIds = texts(generation.fileIds, 10, 200)
    if (!fileIds) return null
    parsed.fileIds = fileIds
  }
  if (generation.questionTypes !== undefined) {
    const types = texts(generation.questionTypes, 5, 20)
    if (!types || !types.every(type => QUESTION_TYPES.has(type))) return null
    parsed.questionTypes = types as QuestionType[]
  }
  if (generation.questionCount !== undefined) {
    if (!Number.isInteger(generation.questionCount) || (generation.questionCount as number) < 1 || (generation.questionCount as number) > 40) return null
    parsed.questionCount = generation.questionCount as number
  }
  if (generation.language !== undefined) {
    if (generation.language !== 'es' && generation.language !== 'en') return null
    parsed.language = generation.language
  }
  if (generation.lastActionId !== undefined) {
    const id = text(generation.lastActionId, 100)
    if (id === null) return null
    parsed.lastActionId = id
  }
  return parsed
}

function parseAssignmentQuestion(value: unknown): DraftAssignmentQuestion | null {
  const question = object(value)
  if (!question || typeof question.type !== 'string' || !QUESTION_TYPES.has(question.type)) return null
  const questionText = text(question.text, DRAFT_LIMITS.textChars)
  const points = question.points
  if (questionText === null || typeof points !== 'number' || !Number.isFinite(points) || points < 0 || points > 100) return null
  const parsed: DraftAssignmentQuestion = { type: question.type as QuestionType, text: questionText, points }
  if (question.options !== undefined) {
    const options = texts(question.options, DRAFT_LIMITS.options, DRAFT_LIMITS.optionChars)
    if (!options) return null
    parsed.options = options
  }
  if (question.answer !== undefined) {
    const answer = text(question.answer, DRAFT_LIMITS.optionChars)
    if (answer === null) return null
    parsed.answer = answer
  }
  if (question.fuentes !== undefined) {
    const fuentes = parseSources(question.fuentes)
    if (!fuentes) return null
    parsed.fuentes = fuentes
  }
  return parsed
}

function parseQuizQuestion(value: unknown): QuizQuestion | null {
  const question = object(value)
  if (!question) return null
  const pregunta = text(question.pregunta, DRAFT_LIMITS.textChars)
  const opciones = texts(question.opciones, DRAFT_LIMITS.options, DRAFT_LIMITS.optionChars)
  const respuesta = text(question.respuesta ?? '', DRAFT_LIMITS.optionChars)
  const explicacion = text(question.explicacion ?? '', DRAFT_LIMITS.textChars)
  if (pregunta === null || !opciones || respuesta === null || explicacion === null) return null
  return { pregunta, opciones, respuesta, explicacion }
}

/**
 * Checks untrusted draft content for a kind and returns a copy with only the known fields.
 * Structure and sizes only: a draft can be incomplete while the teacher edits it.
 */
export function parseDraftContent(kind: DraftKind, value: unknown): DraftContent | null {
  const content = object(value)
  if (!content || content.version !== 1) return null
  const title = text(content.title ?? '', DRAFT_LIMITS.titleChars)
  const generation = parseGeneration(content.generation)
  if (title === null || generation === null) return null

  if (publishedKindOf(kind) === 'quiz') {
    if (!Array.isArray(content.questions) || content.questions.length > DRAFT_LIMITS.quizQuestions) return null
    const questions = content.questions.map(parseQuizQuestion)
    if (questions.some(question => question === null)) return null
    const limit = content.timeLimitMinutes ?? null
    if (limit !== null && !(Number.isInteger(limit) && (limit as number) >= 1 && (limit as number) <= 300)) return null
    return { version: 1, title, questions: questions as QuizQuestion[], timeLimitMinutes: limit as number | null, ...(generation ? { generation } : {}) }
  }

  const instructions = text(content.instructions ?? '', DRAFT_LIMITS.instructionsChars)
  const assignmentType = content.assignmentType ?? (kind === 'asignacion' ? 'upload' : 'qa')
  const maxScore = content.maxScore ?? 100
  const dueAt = content.dueAt ?? null
  const unitId = content.unitId ?? null
  if (instructions === null || typeof assignmentType !== 'string' || !ASSIGNMENT_TYPES.has(assignmentType)) return null
  if (typeof maxScore !== 'number' || !Number.isFinite(maxScore) || maxScore < 1 || maxScore > 100) return null
  if (dueAt !== null && !(Number.isInteger(dueAt) && (dueAt as number) > 0)) return null
  if (unitId !== null && text(unitId, 200) === null) return null
  if (!Array.isArray(content.questions) || content.questions.length > DRAFT_LIMITS.assignmentQuestions) return null
  const questions = content.questions.map(parseAssignmentQuestion)
  if (questions.some(question => question === null)) return null
  const fuentes = parseSources(content.fuentes ?? [])
  const rubric = optionalText(content.rubric, DRAFT_LIMITS.rubricChars)
  if (!fuentes || rubric === null) return null
  return {
    version: 1, title, instructions, assignmentType: assignmentType as AssignmentDraftContent['assignmentType'],
    maxScore, dueAt: dueAt as number | null, unitId: unitId as string | null,
    questions: questions as DraftAssignmentQuestion[], fuentes, ...(rubric ? { rubric } : {}), ...(generation ? { generation } : {}),
  }
}
