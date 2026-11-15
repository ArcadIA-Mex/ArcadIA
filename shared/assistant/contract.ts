import type { DraftKind } from '../assessments/draftContract'
import { LESSON_LIMITS, isLessonDate } from '../lessons/lessonPlanContract'

/**
 * The teacher assistant: one chat message is a turn, a turn has up to three actions,
 * and every created resource is referenced by a ResourceRef rather than a URL.
 */

/**
 * Everything the resolver can name. The registry decides which are available; the rest
 * get an honest "not available yet" instead of being swapped for something else.
 */
export const ASSISTANT_INTENTS = [
  'answer',
  'create_assignment',
  'create_quiz',
  'create_long_assignment',
  'create_exam',
  'create_lesson_plan',
  'create_study_plan',
  'create_presentation',
  'edit_resource',
  'open_resource',
] as const
export type AssistantIntent = typeof ASSISTANT_INTENTS[number]

export const ASSISTANT_LIMITS = {
  messageChars: 4_000,
  actions: 3,
  topicChars: 300,
  instructionsChars: 2_000,
  clarificationChars: 300,
  clarificationOptions: 4,
  optionChars: 80,
  /** Assistant requests are capped below the wizards' 40 to keep generation cost down. */
  questionCount: 20,
  /** Files one message can attach, the same cap as a generation source. */
  files: 10,
  /** A handle such as C1, R2 or A3. */
  refChars: 20,
} as const

/** How an edit changes a resource: add questions to what is there, or redo it with the change. */
export const EDIT_MODES = ['add_questions', 'rewrite'] as const
export type EditMode = typeof EDIT_MODES[number]

export const ASSISTANT_QUESTION_TYPES = ['open', 'short', 'mcq', 'true_false', 'fill_blank'] as const
export type AssistantQuestionType = typeof ASSISTANT_QUESTION_TYPES[number]

/** One action as the model proposes it. Handles (C1, R1) are bound to real ids on the server. */
export interface ResolvedAction {
  intent: AssistantIntent
  classRef: string | null
  topic: string | null
  instructions: string | null
  questionCount: number | null
  questionTypes: AssistantQuestionType[]
  /** R1, R2…: the existing resource an edit or an open is about. */
  resourceRef: string | null
  /** A1, A2…: which attached files to use. Empty means all of them. */
  fileRefs: string[]
  /** Only for edit_resource. */
  editMode: EditMode | null
  /** Only for create_lesson_plan: the session length, clamped to 30 to 120. */
  minutes: number | null
  /** Only for create_lesson_plan: the day of the class, `YYYY-MM-DD`. */
  date: string | null
  /** Only for answer: the source library topics to search (one, at most two). The server checks them. Empty otherwise. */
  topics: string[]
}

export interface Clarification {
  /** Set when the server asked, from its own rules; absent when the model asked. */
  code?: 'class_required' | 'topic_required' | 'kind_required' | 'resource_required' | 'change_required'
  question: string
  options: string[]
}

export type ResolverOutput =
  | { kind: 'actions'; actions: ResolvedAction[] }
  | { kind: 'clarify'; clarification: Clarification }

/** Where a result lives. Built into a link by resourcePath, never stored as a URL. */
export type ResourceRef =
  | { type: 'assessment_draft'; kind: DraftKind; id: string }
  | { type: 'lesson_plan'; id: string }
  /** A published tarea or asignación. */
  | { type: 'assignment'; id: string }
  /** A published cuestionario or examen. */
  | { type: 'quiz'; id: string }
  | { type: 'wizard'; kind: 'asignacion' | 'examen' }

/** What an assistant edit or open can point at: the resources a teacher still edits. */
export type EditableRef = Extract<ResourceRef, { type: 'assessment_draft' | 'lesson_plan' }>

export type TurnStatus = 'resolving' | 'clarify' | 'executing' | 'done' | 'failed'
export type ActionStatus = 'pending' | 'processing' | 'completed' | 'failed' | 'unavailable'

export interface AssistantSource {
  /** The book title, or a web page's title (its site when it has none). */
  libro: string
  pagina: number | null
  /** A web page the answer came from (the source library or the open web). */
  url?: string
  /** Outside the source of truth library: shown as unverified, with the "AI can make mistakes" note. */
  externa?: boolean
}

export interface AssistantAction {
  id: string
  ordinal: number
  intent: AssistantIntent
  status: ActionStatus
  /** What the assistant assumed, shown on the card so the teacher can catch a wrong guess. */
  assumptions: {
    classId?: string
    classLabel?: string
    topic?: string
    questionCount?: number
    /** Filenames of the files used as the source. */
    files?: string[]
    /** The existing resource an edit is about. */
    resourceTitle?: string
    minutes?: number
  }
  result?: {
    resource?: ResourceRef
    title?: string
    questionCount?: number
    /** Textbooks, or the filenames of the teacher's files, the result was written from. */
    books?: string[]
    answer?: { text: string; sources: AssistantSource[] }
    /** A lesson plan's length. */
    minutes?: number
    /** Set on an edit: how the resource changed, and how many questions were added. */
    change?: EditMode
    added?: number
    /** The edited resource was already published: this is a new draft copy, the published one didn't change. */
    copiedFromPublished?: boolean
  }
  errorCode?: string
  errorParams?: Record<string, string | number>
  /** Prompts the teacher can send next, for example topics that are in the book. */
  suggestions?: string[]
  retryable: boolean
}

export interface AssistantTurn {
  id: string
  chatId: string
  clientMessageId: string
  message: string
  status: TurnStatus
  clarification?: Clarification
  actions: AssistantAction[]
  /** Files attached to the message that are still the teacher's. */
  files?: Array<{ id: string; filename: string }>
  errorCode?: string
  createdAt: number
}

export interface AssistantRequest {
  clientMessageId: string
  chatId: string
  message: string
  classId?: string
  /**
   * The teacher's "Allow academic sources" switch. False answers only from the class textbooks;
   * true also searches the source library and the open web. Absent counts as true, the teacher default.
   */
  allowExternal?: boolean
  /** The teacher's own uploaded files. Someone else's file is a 404 before any AI call. */
  fileIds?: string[]
  language?: 'es' | 'en'
}

export interface AssistantTurnResponse { turn: AssistantTurn }
export interface AssistantTurnsResponse { turns: AssistantTurn[] }

/** The screen for a result. Assessment drafts open in the creation wizard, at review. */
export function resourcePath(ref: ResourceRef): string {
  if (ref.type === 'wizard') {
    return ref.kind === 'asignacion' ? '/docente/tareas/nueva?type=upload&from=assistant' : '/docente/quizzes/nuevo?from=assistant'
  }
  if (ref.type === 'lesson_plan') return `/docente/lecciones/${encodeURIComponent(ref.id)}`
  if (ref.type === 'assignment') return `/docente/tareas/${encodeURIComponent(ref.id)}`
  if (ref.type === 'quiz') return `/docente/quizzes/${encodeURIComponent(ref.id)}`
  const wizard = ref.kind === 'tarea' || ref.kind === 'asignacion' ? '/docente/tareas/nueva' : '/docente/quizzes/nuevo'
  return `${wizard}?draft=${encodeURIComponent(ref.id)}&from=assistant`
}

type JsonObject = Record<string, unknown>
const object = (value: unknown): JsonObject | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as JsonObject : null

/** Optional text: missing, null and blank become null; anything else must be a short enough string. */
function optionalText(value: unknown, max: number): string | null | undefined {
  if (value === undefined || value === null) return null
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed.length > max ? undefined : trimmed || null
}

function parseAction(value: unknown): ResolvedAction | null {
  const action = object(value)
  if (!action || typeof action.intent !== 'string' || !(ASSISTANT_INTENTS as readonly string[]).includes(action.intent)) return null
  const classRef = optionalText(action.classRef, 20)
  const topic = optionalText(action.topic, ASSISTANT_LIMITS.topicChars)
  const instructions = optionalText(action.instructions, ASSISTANT_LIMITS.instructionsChars)
  if (classRef === undefined || topic === undefined || instructions === undefined) return null
  let questionCount: number | null = null
  if (action.questionCount !== undefined && action.questionCount !== null) {
    if (!Number.isInteger(action.questionCount) || (action.questionCount as number) < 1) return null
    questionCount = Math.min(action.questionCount as number, ASSISTANT_LIMITS.questionCount)
  }
  const types = action.questionTypes ?? []
  if (!Array.isArray(types) || !types.every(type => (ASSISTANT_QUESTION_TYPES as readonly unknown[]).includes(type))) return null
  // Added after the first version of the contract, so a reply without them still parses.
  const resourceRef = optionalText(action.resourceRef, ASSISTANT_LIMITS.refChars)
  const fileRefs = action.fileRefs ?? []
  if (resourceRef === undefined || !Array.isArray(fileRefs) || fileRefs.length > ASSISTANT_LIMITS.files) return null
  if (!fileRefs.every(ref => typeof ref === 'string' && ref.trim() && ref.length <= ASSISTANT_LIMITS.refChars)) return null
  const editMode = action.editMode ?? null
  if (editMode !== null && !(EDIT_MODES as readonly unknown[]).includes(editMode)) return null
  let minutes: number | null = null
  if (action.minutes !== undefined && action.minutes !== null) {
    if (!Number.isInteger(action.minutes)) return null
    minutes = Math.min(Math.max(action.minutes as number, LESSON_LIMITS.minMinutes), LESSON_LIMITS.maxMinutes)
  }
  // A date the model got wrong is dropped rather than failing the whole reply.
  const date = isLessonDate(action.date) ? action.date : null
  // Only routes the library search; the server keeps known topics. Never a reason to fail.
  const topics = Array.isArray(action.topics) ? action.topics.filter((t): t is string => typeof t === 'string').slice(0, 4) : []
  return {
    intent: action.intent as AssistantIntent, classRef, topic, instructions, questionCount, topics,
    questionTypes: [...new Set(types as AssistantQuestionType[])],
    resourceRef, fileRefs: [...new Set((fileRefs as string[]).map(ref => ref.trim()))], editMode: editMode as EditMode | null, minutes, date,
  }
}

/**
 * Checks the resolver's untrusted output. Anything outside the contract, including an
 * intent the assistant doesn't have (such as "publish"), makes the whole output invalid.
 */
export function parseResolverOutput(value: unknown): ResolverOutput | null {
  const output = object(value)
  if (!output) return null
  if (output.kind === 'clarify') {
    const clarification = object(output.clarification)
    const question = optionalText(clarification?.question, ASSISTANT_LIMITS.clarificationChars)
    const options = clarification?.options ?? []
    if (!question || !Array.isArray(options) || options.length > ASSISTANT_LIMITS.clarificationOptions) return null
    if (!options.every(option => typeof option === 'string' && option.trim() && option.length <= ASSISTANT_LIMITS.optionChars)) return null
    return { kind: 'clarify', clarification: { question, options: (options as string[]).map(option => option.trim()) } }
  }
  if (output.kind !== 'actions' || !Array.isArray(output.actions)) return null
  if (output.actions.length === 0 || output.actions.length > ASSISTANT_LIMITS.actions) return null
  const actions = output.actions.map(parseAction)
  if (actions.some(action => action === null)) return null
  return { kind: 'actions', actions: actions as ResolvedAction[] }
}
