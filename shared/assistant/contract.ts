import type { DraftKind } from '../assessments/draftContract'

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
} as const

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
}

export interface Clarification {
  /** Set when the server asked, from its own rules; absent when the model asked. */
  code?: 'class_required' | 'topic_required' | 'kind_required'
  question: string
  options: string[]
}

export type ResolverOutput =
  | { kind: 'actions'; actions: ResolvedAction[] }
  | { kind: 'clarify'; clarification: Clarification }

/** Where a result lives. Built into a link by resourcePath, never stored as a URL. */
export type ResourceRef =
  | { type: 'assessment_draft'; kind: DraftKind; id: string }
  | { type: 'wizard'; kind: 'asignacion' | 'examen' }

export type TurnStatus = 'resolving' | 'clarify' | 'executing' | 'done' | 'failed'
export type ActionStatus = 'pending' | 'processing' | 'completed' | 'failed' | 'unavailable'

export interface AssistantSource { libro: string; pagina: number | null }

export interface AssistantAction {
  id: string
  ordinal: number
  intent: AssistantIntent
  status: ActionStatus
  /** What the assistant assumed, shown on the card so the teacher can catch a wrong guess. */
  assumptions: { classId?: string; classLabel?: string; topic?: string; questionCount?: number }
  result?: {
    resource?: ResourceRef
    title?: string
    questionCount?: number
    books?: string[]
    answer?: { text: string; sources: AssistantSource[] }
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
  errorCode?: string
  createdAt: number
}

export interface AssistantRequest {
  clientMessageId: string
  chatId: string
  message: string
  classId?: string
  language?: 'es' | 'en'
}

export interface AssistantTurnResponse { turn: AssistantTurn }
export interface AssistantTurnsResponse { turns: AssistantTurn[] }

/** The screen for a result. Assessment drafts open in the creation wizard, at review. */
export function resourcePath(ref: ResourceRef): string {
  if (ref.type === 'wizard') {
    return ref.kind === 'asignacion' ? '/docente/tareas/nueva?type=upload&from=assistant' : '/docente/quizzes/nuevo?from=assistant'
  }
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
  return {
    intent: action.intent as AssistantIntent, classRef, topic, instructions, questionCount,
    questionTypes: [...new Set(types as AssistantQuestionType[])],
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
