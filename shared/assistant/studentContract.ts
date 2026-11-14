import type { StudyKind } from '../study/studyContract'
import type { ActionStatus, AssistantSource, TurnStatus } from './contract'

/**
 * The student assistant: the same turn engine as the teacher's, with its own intents. A
 * student can ask, open their own work, textbook sections and study items, and make or
 * change private study tools. Nothing here publishes, submits or grades anything.
 */

export const STUDENT_INTENTS = [
  'answer',
  'open_work',
  'open_section',
  'open_study_item',
  'create_practice_quiz',
  'create_flashcards',
  'create_study_plan',
  'edit_study_item',
] as const
export type StudentIntent = typeof STUDENT_INTENTS[number]

/** How an answer is written; it also picks the agent teachers see in Monitor. */
export const ANSWER_STYLES = ['explain', 'summarize', 'key_ideas'] as const
export type AnswerStyle = typeof ANSWER_STYLES[number]

/** Add questions or cards to an item, or make it again with the change. */
export const STUDY_EDIT_MODES = ['add', 'rewrite'] as const
export type StudyEditMode = typeof STUDY_EDIT_MODES[number]

export const STUDENT_ASSISTANT_LIMITS = {
  messageChars: 2_000,
  /** Fewer than the teacher's three: student turns already pay for a scope check. */
  actions: 2,
  topicChars: 200,
  instructionsChars: 1_000,
  refChars: 20,
  count: 15,
  clarificationChars: 300,
  clarificationOptions: 4,
  optionChars: 80,
  /** Photos or PDFs one message can attach. */
  files: 3,
} as const

/** One action as the model proposes it. Handles (S1, W1, E1) are bound to real ids on the server. */
export interface StudentResolvedAction {
  intent: StudentIntent
  /** S1, S2…: a subject the student takes. */
  subjectRef: string | null
  topic: string | null
  instructions: string | null
  /** Only for answer. */
  style: AnswerStyle | null
  /** W1, W2…: one of the student's quizzes or assignments. */
  workRef: string | null
  /** E1, E2…: one of the student's study items. */
  itemRef: string | null
  /** Only for edit_study_item. */
  editMode: StudyEditMode | null
  /** How many questions or cards, when the student gave a number. */
  count: number | null
}

export interface StudentClarification {
  /** Set when the server asked, from its own rules; absent when the model asked. */
  code?: 'subject_required' | 'topic_required' | 'item_required' | 'work_required' | 'section_required'
  question: string
  options: string[]
}

export type StudentResolverOutput =
  | { kind: 'actions'; actions: StudentResolvedAction[] }
  | { kind: 'clarify'; clarification: StudentClarification }

/** Where a result lives. Built into a link by studentResourcePath, never stored as a URL. */
export type StudentResourceRef =
  | { type: 'study_item'; kind: StudyKind; id: string }
  | { type: 'textbook_section'; subject: string; id: string }
  | { type: 'student_work'; kind: 'quiz' | 'assignment'; id: string }

export function studentResourcePath(ref: StudentResourceRef): string {
  if (ref.type === 'study_item') return `/estudiante/estudio/${encodeURIComponent(ref.id)}`
  if (ref.type === 'textbook_section') return `/estudiante/materias/${encodeURIComponent(ref.subject)}/seccion/${encodeURIComponent(ref.id)}`
  return `/estudiante/trabajo/${ref.kind === 'quiz' ? 'quiz' : 'tarea'}/${encodeURIComponent(ref.id)}`
}

/** `pista` when the question is about work the student hasn't turned in yet. */
export type AnswerMode = 'respuesta' | 'pista'

export interface StudentAssistantAction {
  id: string
  ordinal: number
  intent: StudentIntent
  status: ActionStatus
  /** What the assistant assumed, shown on the card so the student can catch a wrong guess. */
  assumptions: { subject?: string; sectionTitle?: string; topic?: string; itemTitle?: string; workTitle?: string; count?: number; files?: string[] }
  result?: {
    resource?: StudentResourceRef
    title?: string
    /** Questions, cards or days of a study item. */
    size?: number
    answer?: { text: string; sources: AssistantSource[]; mode: AnswerMode }
    change?: StudyEditMode
    added?: number
  }
  errorCode?: string
  errorParams?: Record<string, string | number>
  suggestions?: string[]
  retryable: boolean
}

/** What the chat was about when the message was sent. */
export interface StudentAssistantContext {
  subject?: string
  sectionId?: string
  sectionTitle?: string
  /** From an assignment or quiz page (`work:<id>`): hints only while it is open. */
  workId?: string
  /** The chat's own key, such as `textbook:<sectionId>`, so a side panel finds its chat again. */
  contextKey?: string
  /** The student's "Allow academic sources" switch when the message was sent, so a retry keeps it. */
  allowExternal?: boolean
}

export interface StudentAssistantTurn {
  id: string
  chatId: string
  clientMessageId: string
  message: string
  status: TurnStatus
  clarification?: StudentClarification
  actions: StudentAssistantAction[]
  context: StudentAssistantContext
  /** Attachments of the message that are still the student's. */
  files?: Array<{ id: string; filename: string }>
  /** `out_of_scope` when the scope check refused; the prompt was given back. */
  errorCode?: string
  createdAt: number
}

export interface StudentAssistantRequest {
  clientMessageId: string
  chatId: string
  message: string
  subject?: string
  sectionId?: string
  /**
   * The chat's key. `work:<id>` from an assignment or quiz page makes the turn hints only while
   * that work is open; any other key (a textbook section, a unit) only names the chat.
   */
  contextKey?: string
  /** The student's own uploaded photos or PDFs. Someone else's file is a 404 before any AI call. */
  fileIds?: string[]
  language?: 'es' | 'en'
  /**
   * The "Allow academic sources" switch. False answers only from the student's textbooks; true
   * also searches the source library and then the open web. Absent counts as true, as before the switch existed.
   */
  allowExternal?: boolean
}

/** The daily prompt count after this turn, for "X de Y consultas hoy". */
export interface StudentQuota { used: number; limit: number }

export interface StudentAssistantTurnResponse { turn: StudentAssistantTurn; quota: StudentQuota }
export interface StudentAssistantTurnsResponse { turns: StudentAssistantTurn[] }

type JsonObject = Record<string, unknown>
const object = (value: unknown): JsonObject | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as JsonObject : null

function optionalText(value: unknown, max: number): string | null | undefined {
  if (value === undefined || value === null) return null
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed.length > max ? undefined : trimmed || null
}

function optionalEnum<T extends string>(value: unknown, allowed: readonly T[]): T | null | undefined {
  if (value === undefined || value === null) return null
  return (allowed as readonly unknown[]).includes(value) ? value as T : undefined
}

function parseAction(value: unknown): StudentResolvedAction | null {
  const action = object(value)
  if (!action || typeof action.intent !== 'string' || !(STUDENT_INTENTS as readonly string[]).includes(action.intent)) return null
  const L = STUDENT_ASSISTANT_LIMITS
  const subjectRef = optionalText(action.subjectRef, L.refChars)
  const topic = optionalText(action.topic, L.topicChars)
  const instructions = optionalText(action.instructions, L.instructionsChars)
  const workRef = optionalText(action.workRef, L.refChars)
  const itemRef = optionalText(action.itemRef, L.refChars)
  const style = optionalEnum(action.style, ANSWER_STYLES)
  const editMode = optionalEnum(action.editMode, STUDY_EDIT_MODES)
  if ([subjectRef, topic, instructions, workRef, itemRef, style, editMode].some(v => v === undefined)) return null
  let count: number | null = null
  if (action.count !== undefined && action.count !== null) {
    if (!Number.isInteger(action.count) || (action.count as number) < 1) return null
    count = Math.min(action.count as number, L.count)
  }
  return {
    intent: action.intent as StudentIntent,
    subjectRef: subjectRef!, topic: topic!, instructions: instructions!, workRef: workRef!, itemRef: itemRef!,
    style: style!, editMode: editMode!, count,
  }
}

/**
 * Checks the student resolver's untrusted output. A teacher intent such as create_quiz,
 * or any other name outside STUDENT_INTENTS, makes the whole output invalid.
 */
export function parseStudentResolverOutput(value: unknown): StudentResolverOutput | null {
  const output = object(value)
  if (!output) return null
  if (output.kind === 'clarify') {
    const clarification = object(output.clarification)
    const question = optionalText(clarification?.question, STUDENT_ASSISTANT_LIMITS.clarificationChars)
    const options = clarification?.options ?? []
    if (!question || !Array.isArray(options) || options.length > STUDENT_ASSISTANT_LIMITS.clarificationOptions) return null
    if (!options.every(option => typeof option === 'string' && option.trim() && option.length <= STUDENT_ASSISTANT_LIMITS.optionChars)) return null
    return { kind: 'clarify', clarification: { question, options: (options as string[]).map(option => option.trim()) } }
  }
  if (output.kind !== 'actions' || !Array.isArray(output.actions)) return null
  if (output.actions.length === 0 || output.actions.length > STUDENT_ASSISTANT_LIMITS.actions) return null
  const actions = output.actions.map(parseAction)
  if (actions.some(action => action === null)) return null
  return { kind: 'actions', actions: actions as StudentResolvedAction[] }
}
