import { db } from '../../db/runtime'
import { newId } from '../../utils/id'
import type { JWTPayload } from '../../utils/jwt'
import { appendAssistantExchange, getChat, setAssistantReply } from '../chatHistory'
import { withAIMeter, type AIUsage } from '../openai'
import { errorName, log } from '../../utils/logger'
import { CRISIS_REPLY, checkStudentChatScope, looksLikeCrisis } from '../studentChatScope'
import { countTodayPrompts, getStudentLimits, refundPrompt, reservePrompt, type PromptAgent } from '../studentQuota'
import { fileOwnerOf, parseFileIds } from '../fileGrounding'
import { loadFileTexts, type FileText } from '../userFiles'
import { UPLOAD_PROMPT_LOG } from '@shared/files/contract'
import type { StudyKind } from '@shared/study/studyContract'
import {
  STUDENT_ASSISTANT_LIMITS,
  type StudentAssistantAction, type StudentAssistantContext, type StudentAssistantRequest, type StudentAssistantTurn,
  type StudentClarification, type StudentIntent, type StudentQuota,
} from '@shared/assistant/studentContract'
import { loadOpenWork, matchOpenWork, workIdFromContext } from './openWork'
import { OPEN_INTENTS, asksToOpen, bindStudentActions, namesOneOf, type StudentBoundAction } from './studentBinding'
import { STUDENT_EXECUTORS, type StudentActionResult } from './studentExecutors'
import { resolveStudentMessage } from './studentResolver'
import {
  AssistantError, CHAT_ID, ID, insertActions, loadTurnRecord, now, reopenActions, runActionsWithinBudget, runClaimedAction,
  storedAction, turnForMessage, turnIdsForChat, turnsInFlight, type ActionRow, storedTurnContext } from './turnCore'

/**
 * Runs student assistant turns on the shared turn core. What differs from the teacher's:
 * - the scope check runs first and fails closed;
 * - each turn reserves one prompt of the daily quota, given back on a refusal or a failure;
 * - hints only for open work, decided by the server before the model runs;
 * - at most two actions, and one turn in flight.
 */

type Owner = Pick<JWTPayload, 'sub' | 'schoolId'>
type History = Array<{ role: 'user' | 'assistant'; text: string }>

const MAX_TURNS_IN_FLIGHT = 1
const RECENT_WORK = 10
const RECENT_ITEMS = 8

const REPLY = {
  es: {
    working: 'Trabajando en ello.',
    failed: 'No pude entender la petición. Intenta de nuevo.',
    unavailable: 'No pude revisar tu pregunta en este momento. Intenta de nuevo. No se utilizó ninguna consulta.',
    outOfScope: 'Puedo ayudarte con preguntas educativas y a estudiar. Haz una pregunta de aprendizaje o elige una sección del libro. No se utilizó ninguna consulta.',
  },
  en: {
    working: 'Working on it.',
    failed: "I couldn't understand that request. Try again.",
    unavailable: "I couldn't check your question right now. Try again. No question was used.",
    outOfScope: 'I can help with educational questions and studying. Please ask a learning question or choose a textbook section. No question was used.',
  },
} as const

/** The closest existing Monitor agent, so the CHECK constraint, filters and labels stay as they are. */
export function promptAgentFor(action: Pick<StudentBoundAction, 'intent' | 'style'> | undefined): PromptAgent {
  if (!action) return 'explica'
  if (action.intent === 'answer') return action.style === 'summarize' ? 'resumia' : action.style === 'key_ideas' ? 'destaca' : 'explica'
  if (action.intent.startsWith('open_')) return 'busca'
  return 'planifica'
}

// ── Reading turns ────────────────────────────────────────────────────────────

function toAction(row: ActionRow): StudentAssistantAction {
  const params = JSON.parse(row.params_json) as StudentBoundAction
  return {
    ...storedAction<StudentActionResult>(row),
    intent: row.intent as StudentIntent,
    assumptions: {
      ...(params.subject ? { subject: params.subject } : {}), ...(params.sectionTitle ? { sectionTitle: params.sectionTitle } : {}),
      ...(params.topic ? { topic: params.topic } : {}), ...(params.item ? { itemTitle: params.item.title } : {}),
      ...(params.work ? { workTitle: params.work.title } : {}), ...(params.count ? { count: params.count } : {}),
      ...(params.fileNames?.length ? { files: params.fileNames } : {}),
    },
  }
}


async function loadTurn(owner: Owner, turnId: string): Promise<StudentAssistantTurn | null> {
  const record = await loadTurnRecord(owner, 'estudiante', turnId)
  if (!record) return null
  const { turn } = record
  const actions = record.actions.map(toAction)
  const files = await turnFiles(owner, storedFileIds(turn.file_ids_json))
  // A turn a restart cut off, or whose actions all failed, gives its prompt back.
  if (record.status === 'failed' || (record.status === 'done' && !actions.some(a => a.status === 'completed'))) await refundPrompt(turn.id)
  return {
    id: turn.id,
    chatId: turn.chat_id,
    clientMessageId: turn.client_message_id,
    message: turn.message,
    status: record.status,
    ...(turn.clarification_json ? { clarification: JSON.parse(turn.clarification_json) as StudentClarification } : {}),
    actions,
    context: storedTurnContext<StudentAssistantContext>(turn.context_json, turn.id),
    ...(files.length ? { files } : {}),
    ...(record.errorCode ? { errorCode: record.errorCode } : {}),
    createdAt: Number(turn.created_at),
  }
}

export const getStudentTurn = (owner: Owner, turnId: string) => loadTurn(owner, turnId)

export async function listStudentTurns(owner: Owner, chatId: string) {
  const turns: StudentAssistantTurn[] = []
  for (const id of await turnIdsForChat(owner, 'estudiante', chatId)) {
    const turn = await loadTurn(owner, id)
    if (turn) turns.push(turn)
  }
  return turns
}

export async function studentQuota(user: JWTPayload): Promise<StudentQuota> {
  const limits = await getStudentLimits(user)
  return { used: await countTodayPrompts(user.sub), limit: limits.dailyLimit }
}

// ── Context ──────────────────────────────────────────────────────────────────

function parseRequest(body: unknown): StudentAssistantRequest {
  const value = body !== null && typeof body === 'object' ? body as Record<string, unknown> : {}
  const message = typeof value.message === 'string' ? value.message.trim() : ''
  const invalid = (text: string) => new AssistantError(400, 'assistant_invalid', text)
  if (typeof value.clientMessageId !== 'string' || !ID.test(value.clientMessageId)) throw invalid('Mensaje inválido')
  if (typeof value.chatId !== 'string' || !CHAT_ID.test(value.chatId)) throw invalid('Conversación inválida')
  if (!message || message.length > STUDENT_ASSISTANT_LIMITS.messageChars) throw invalid('Mensaje inválido')
  for (const key of ['subject', 'sectionId', 'contextKey'] as const) {
    if (value[key] !== undefined && value[key] !== null && (typeof value[key] !== 'string' || (value[key] as string).length > 200)) throw invalid('Contexto inválido')
  }
  // Any short key names the chat; only `work:<id>` changes what the assistant does, so it must parse.
  if (typeof value.contextKey === 'string' && value.contextKey.startsWith('work:') && !workIdFromContext(value.contextKey)) throw invalid('Contexto inválido')
  const fileIds = parseFileIds(value.fileIds)
  if (!fileIds || fileIds.length > STUDENT_ASSISTANT_LIMITS.files) throw invalid('Archivos inválidos')
  if (value.allowExternal !== undefined && typeof value.allowExternal !== 'boolean') throw invalid('Contexto inválido')
  return {
    clientMessageId: value.clientMessageId, chatId: value.chatId, message,
    ...(value.subject ? { subject: value.subject as string } : {}),
    ...(value.sectionId ? { sectionId: value.sectionId as string } : {}),
    ...(value.contextKey ? { contextKey: value.contextKey as string } : {}),
    ...(fileIds.length ? { fileIds } : {}),
    language: value.language === 'en' ? 'en' : 'es',
    ...(typeof value.allowExternal === 'boolean' ? { allowExternal: value.allowExternal } : {}),
  }
}

interface TurnContext {
  subjects: string[]
  section: { id: string; title: string; subject: string } | null
  contextWork: { kind: 'quiz' | 'assignment'; id: string; title: string; subject: string } | null
  context: StudentAssistantContext
  /** Attached files with their text, for the open-work matcher. The resolver only sees their names. */
  files: FileText[]
}

/**
 * The subject, section and work the message is about, each checked against the student
 * before any model call. Someone else's section or work is a 404.
 */
async function checkContext(user: JWTPayload, request: Pick<StudentAssistantRequest, 'subject' | 'sectionId' | 'contextKey' | 'fileIds' | 'allowExternal'>): Promise<TurnContext> {
  const rows = user.grade && user.groupName
    ? await db.query(`SELECT DISTINCT subject FROM classes WHERE school_id = ? AND grade = ? AND group_name = ? AND is_active = 1 ORDER BY subject`)
      .all(user.schoolId, user.grade, user.groupName) as Array<{ subject: string }>
    : []
  const subjects = rows.map(row => row.subject)
  if (request.subject && !subjects.includes(request.subject)) throw new AssistantError(404, 'subject_not_found', 'Materia no encontrada')
  let section: TurnContext['section'] = null
  if (request.sectionId) {
    const row = await db.query(`SELECT id, unit_name, subject FROM toc_items WHERE id = ? AND grade = ? AND depth > 0`).get(request.sectionId, user.grade) as
      { id: string; unit_name: string; subject: string } | null
    if (!row || !subjects.includes(row.subject)) throw new AssistantError(404, 'section_not_found', 'Sección no encontrada')
    section = { id: row.id, title: row.unit_name, subject: row.subject }
  }
  let contextWork: TurnContext['contextWork'] = null
  const workId = workIdFromContext(request.contextKey)
  if (workId) {
    const quiz = await db.query(`SELECT id, title, subject FROM published_quizzes WHERE id = ? AND school_id = ? AND grade = ? AND group_name = ?`)
      .get(workId, user.schoolId, user.grade, user.groupName) as { id: string; title: string; subject: string } | null
    const assignment = quiz ? null : await db.query(`SELECT id, title, subject FROM published_assignments WHERE id = ? AND school_id = ? AND grade = ? AND group_name = ?`)
      .get(workId, user.schoolId, user.grade, user.groupName) as { id: string; title: string; subject: string } | null
    if (!quiz && !assignment) throw new AssistantError(404, 'work_not_found', 'Trabajo no encontrado')
    contextWork = quiz ? { kind: 'quiz', id: quiz.id, title: quiz.title, subject: quiz.subject } : { kind: 'assignment', id: assignment!.id, title: assignment!.title, subject: assignment!.subject }
  }
  const loaded = request.fileIds?.length ? await loadFileTexts(fileOwnerOf(user), request.fileIds) : { files: [], missing: [] }
  if (loaded.missing.length) throw new AssistantError(404, 'file_not_found', 'Archivo no encontrado')
  const subject = request.subject ?? section?.subject
  return {
    subjects, section, contextWork, files: loaded.files,
    context: {
      ...(subject ? { subject } : {}), ...(section ? { sectionId: section.id, sectionTitle: section.title } : {}),
      ...(workId ? { workId } : {}), ...(request.contextKey ? { contextKey: request.contextKey } : {}),
      ...(request.allowExternal !== undefined ? { allowExternal: request.allowExternal } : {}),
    },
  }
}

/** The student's recent quizzes and assignments as W1, W2…: titles, status and due date only. */
async function studentWork(user: JWTPayload) {
  if (!user.grade || !user.groupName) return []
  const quizzes = await db.query(`SELECT pq.id, pq.title, pq.created_at, qa.id AS done FROM published_quizzes pq
    LEFT JOIN quiz_attempts qa ON qa.quiz_id = pq.id AND qa.student_id = ?
    WHERE pq.school_id = ? AND pq.grade = ? AND pq.group_name = ? ORDER BY pq.created_at DESC LIMIT ${RECENT_WORK}`)
    .all(user.sub, user.schoolId, user.grade, user.groupName) as Array<{ id: string; title: string; created_at: number; done: string | null }>
  const assignments = await db.query(`SELECT pa.id, pa.title, pa.due_at, pa.created_at, s.id AS done FROM published_assignments pa
    LEFT JOIN assignment_submissions s ON s.assignment_id = pa.id AND s.student_id = ?
    WHERE pa.school_id = ? AND pa.grade = ? AND pa.group_name = ? ORDER BY pa.created_at DESC LIMIT ${RECENT_WORK}`)
    .all(user.sub, user.schoolId, user.grade, user.groupName) as Array<{ id: string; title: string; due_at: number | null; created_at: number; done: string | null }>
  const day = (seconds: number | null) => seconds ? new Date(seconds * 1000).toISOString().slice(0, 10) : null
  return [
    ...assignments.map(a => ({ kind: 'assignment' as const, id: String(a.id), title: String(a.title).slice(0, 200), done: !!a.done, due: day(a.due_at), time: Number(a.created_at) })),
    ...quizzes.map(q => ({ kind: 'quiz' as const, id: String(q.id), title: String(q.title).slice(0, 200), done: !!q.done, due: null, time: Number(q.created_at) })),
  ].sort((a, b) => b.time - a.time).slice(0, RECENT_WORK).map((w, index) => ({ ...w, ref: `W${index + 1}` }))
}

/** The student's study items as E1, E2…; the ones this chat made come first. */
async function studentItems(owner: Owner, chatId: string) {
  const made = new Set<string>()
  const results = await db.query(`SELECT a.result_json FROM assistant_actions a JOIN assistant_turns t ON t.id = a.turn_id
    WHERE t.user_id = ? AND t.school_id = ? AND t.role = 'estudiante' AND t.chat_id = ? AND a.status = 'completed' AND a.result_json IS NOT NULL`)
    .all(owner.sub, owner.schoolId, chatId) as Array<{ result_json: string }>
  for (const row of results) {
    try {
      const resource = (JSON.parse(row.result_json) as { result?: StudentActionResult }).result?.resource
      if (resource?.type === 'study_item') made.add(resource.id)
    } catch { /* an unreadable result names nothing */ }
  }
  const rows = await db.query(`SELECT id, kind, title, updated_at FROM student_study_items WHERE student_id = ? AND school_id = ?
    ORDER BY updated_at DESC, id DESC LIMIT 30`).all(owner.sub, owner.schoolId) as Array<{ id: string; kind: StudyKind; title: string; updated_at: number }>
  return rows.map(row => ({ ...row, fromThisChat: made.has(row.id) }))
    .sort((a, b) => Number(b.fromThisChat) - Number(a.fromThisChat) || Number(b.updated_at) - Number(a.updated_at))
    .slice(0, RECENT_ITEMS)
    .map((row, index) => ({ ref: `E${index + 1}`, kind: row.kind, id: row.id, title: String(row.title).slice(0, 100), fromThisChat: row.fromThisChat }))
}

/**
 * The chat's recent messages, as context for the scope check, the resolver and the answer.
 * Refused turns (the question and its refusal) are left out, so each question gets its own scope
 * check: after a few refusals in a chat, GPT-4o-mini kept refusing the next, perfectly good
 * question ("pasos básicos del danzón", answered in a fresh chat). Allowed messages stay, so
 * follow-ups like "¿y por qué?" still have their context.
 */
async function conversation(user: JWTPayload, chatId: string): Promise<History> {
  const chat = await getChat(user, chatId)
  const messages = (chat?.messages ?? []) as Array<History[number] & { turnId?: string }>
  const turnIds = [...new Set(messages.map(m => m.turnId).filter((id): id is string => typeof id === 'string'))]
  const refused = new Set(turnIds.length
    // Crisis turns too: with "Ya no quiero estar aquí" in the history, every later question in the
    // chat was flagged as a crisis again.
    ? (await db.query(`SELECT id FROM assistant_turns WHERE error_code IN ('out_of_scope', 'crisis_support') AND id IN (${turnIds.map(() => '?').join(', ')})`)
      .all(...turnIds) as Array<{ id: string }>).map(row => row.id)
    : [])
  // Counts only, never the messages.
  if (refused.size) log.info('student_assistant.refusals_skipped', { turns: refused.size })
  return messages
    .filter(message => !(message.turnId && refused.has(message.turnId)))
    .slice(-10)
    .map(message => ({ role: message.role, text: String(message.text ?? '').slice(0, 1500) }))
}

// ── Running turns ────────────────────────────────────────────────────────────

/**
 * Runs a student's message. The same clientMessageId returns the same turn. The prompt is
 * reserved before any model call, so a student at the limit gets 429 for free.
 */
export async function runStudentTurn(user: JWTPayload, body: unknown): Promise<StudentAssistantTurn> {
  const request = parseRequest(body)
  const chatOwner = await db.query('SELECT user_id, school_id FROM chat_conversations WHERE id = ?').get(request.chatId) as { user_id: string; school_id: string } | null
  if (chatOwner && (chatOwner.user_id !== user.sub || chatOwner.school_id !== user.schoolId)) throw new AssistantError(404, 'chat_not_found', 'Conversación no encontrada')
  const info = await checkContext(user, request)

  const existing = await turnForMessage(user.sub, request.clientMessageId)
  if (existing) {
    const turn = await loadTurn(user, existing)
    if (turn) return turn
    throw new AssistantError(404, 'turn_not_found', 'No encontrado')
  }
  const limits = await getStudentLimits(user)
  if (!limits.isEnabled) throw new AssistantError(403, 'ai_disabled', 'El uso de IA está deshabilitado por tu maestro en este momento')
  if (await turnsInFlight(user.sub) >= MAX_TURNS_IN_FLIGHT) throw new AssistantError(409, 'assistant_busy', 'Espera a que termine tu otra pregunta')

  const turnId = newId()
  const reservation = await reservePrompt(user, limits, { id: turnId, agent: 'explica', subject: info.context.subject ?? null, prompt: logPrompt(request.message, info.files) })
  if (!reservation.ok) throw new AssistantError(429, 'daily_limit', reservation.body.error, { limitReached: true })
  const time = now()
  await db.run(`INSERT INTO assistant_turns (id, user_id, school_id, role, chat_id, client_message_id, message, class_id, language, status, created_at, updated_at, context_json, file_ids_json)
    VALUES (?, ?, ?, 'estudiante', ?, ?, ?, NULL, ?, 'resolving', ?, ?, ?, ?) ON CONFLICT (user_id, client_message_id) DO NOTHING`,
  [turnId, user.sub, user.schoolId, request.chatId, request.clientMessageId, request.message, request.language, time, time, JSON.stringify(info.context),
    info.files.length ? JSON.stringify(info.files.map(file => file.id)) : null])
  const stored = (await turnForMessage(user.sub, request.clientMessageId))!
  if (stored !== turnId) {
    // A concurrent duplicate won the insert: give this reservation back and report its turn.
    await refundPrompt(turnId)
    return (await loadTurn(user, stored))!
  }
  await resolveAndRun(user, turnId, request, info)
  return (await loadTurn(user, turnId))!
}

async function failTurn(user: JWTPayload, turnId: string, request: StudentAssistantRequest, errorCode: string, reply: string, info: TurnContext) {
  await db.run(`UPDATE assistant_turns SET status = 'failed', error_code = ?, updated_at = ? WHERE id = ?`, [errorCode, now(), turnId])
  await refundPrompt(turnId)
  await appendAssistantExchange(user, request.chatId, { prompt: request.message, reply, turnId, classId: null, meta: chatMeta(request, info) })
}

const chatMeta = (request: StudentAssistantRequest, info: TurnContext) => ({
  ...(info.context.subject ? { subject: info.context.subject } : {}),
  ...(info.section ? { sectionId: info.section.id } : {}),
  ...(request.contextKey ? { contextKey: request.contextKey } : {}),
})

/** How much of an attachment the open-work matcher reads. */
const ATTACHMENT_MATCH_CHARS = 6_000

/** The prompt log says a file was attached, never what it says. */
const logPrompt = (message: string, files: FileText[]) => files.length ? `${message} ${UPLOAD_PROMPT_LOG}` : message

const storedFileIds = (json: string | null): string[] => {
  if (!json) return []
  try { const ids = JSON.parse(json); return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [] } catch { return [] }
}

/** Filenames of a turn's attachments that are still the student's; a deleted or expired file drops out. */
async function turnFiles(owner: Owner, ids: string[]) {
  if (!ids.length) return []
  const rows = await db.query(`SELECT id, filename FROM user_files WHERE user_id = ? AND school_id = ? AND id IN (${ids.map(() => '?').join(', ')})`)
    .all(owner.sub, owner.schoolId, ...ids) as Array<{ id: string; filename: string }>
  const byId = new Map(rows.map(row => [row.id, row.filename]))
  return ids.flatMap(id => byId.has(id) ? [{ id, filename: byId.get(id)! }] : [])
}

async function resolveAndRun(user: JWTPayload, turnId: string, request: StudentAssistantRequest, info: TurnContext) {
  const language = request.language ?? 'es'
  const copy = REPLY[language]
  const history = await conversation(user, request.chatId)
  const usage: AIUsage = { tokens: 0, calls: 0 }
  const meter = <T>(work: () => Promise<T>) => withAIMeter(usage, work)
  try {
    // 1. The scope check first. It fails closed: an error is not an approval.
    // Asking from the page of their own assignment or quiz ("¿Me ayudas con la primera pregunta?")
    // is help with schoolwork the server already checked is theirs. The classifier can't tell that
    // from the words alone and refused it, so it is skipped there. Hint mode still applies below:
    // the work context always matches while the work is open.
    let scope: Awaited<ReturnType<typeof checkStudentChatScope>> | null
    const runScopeCheck = () => meter(() => checkStudentChatScope({
      prompt: request.message, subject: info.context.subject, sectionId: info.section?.id, conversation: history.slice(-6), language,
    }, user))
    const flagsCrisis = (checked: typeof scope) => !!checked && !checked.allowed && 'crisis' in checked && checked.crisis === true
    let crisis: 'classifier' | 'phrases' | null = null
    // The turn id and error class only, never the message. Crisis detection falls back to phrases.
    const scopeCheckFailed = (error: unknown) => log.warn('student_assistant.scope_check_failed', { turnId, onWorkPage: !!info.contextWork, errorClass: errorName(error) })
    if (info.contextWork) {
      scope = { allowed: true, homework: false, topics: [], subject: info.contextWork.subject, section: null, context: '' }
      // Its refusal is skipped on their own work page, never its crisis check: a student can write
      // something worrying from their homework too.
      try {
        if (flagsCrisis(await runScopeCheck())) crisis = 'classifier'
      } catch (error) {
        scopeCheckFailed(error)
        if (looksLikeCrisis(request.message)) crisis = 'phrases'
      }
    } else {
      try {
        scope = await runScopeCheck()
        if (flagsCrisis(scope)) crisis = 'classifier'
      } catch (error) {
        scopeCheckFailed(error)
        scope = null
        // The classifier is down: unmistakable crisis phrases still get the help lines.
        if (looksLikeCrisis(request.message)) crisis = 'phrases'
      }
    }
    if (crisis) {
      // The turn id and how it was detected only, never the message. Help lines instead of any answer, for free.
      log.warn('student_assistant.crisis', { turnId, detectedBy: crisis })
      return failTurn(user, turnId, request, 'crisis_support', CRISIS_REPLY[language], info)
    }
    if (!scope) return failTurn(user, turnId, request, 'scope_unavailable', copy.unavailable, info)
    // The student's work and study items, loaded once (both lists at the same time) for the open
    // check below and the resolver.
    let ownLists: Promise<[Awaited<ReturnType<typeof studentWork>>, Awaited<ReturnType<typeof studentItems>>]> | null = null
    const loadOwnLists = () => ownLists ??= Promise.all([studentWork(user), studentItems(user, request.chatId)])
    // Opening their own work is allowed, but the classifier can't see their titles: "abre mi ensayo
    // de Nash" looked like nothing educational. A request to open that names one of them is allowed.
    let openOnly = false
    if (!scope.allowed && asksToOpen(request.message)) {
      const [ownWork, ownItems] = await loadOwnLists()
      const own = [...ownWork.map(w => w.title), ...ownItems.map(i => i.title)]
      if (namesOneOf(request.message, own)) {
        log.info('student_assistant.scope_open_allowed', { turnId })
        scope = { allowed: true, generalEducation: true, homework: false, topics: [], subject: info.context.subject ?? null, section: null, context: '' }
        // Allowed only to open their own work: an answer here would be the refused question.
        openOnly = true
      }
    }
    if (!scope.allowed) return failTurn(user, turnId, request, 'out_of_scope', copy.outOfScope, info)

    // 2. Hints only for open work. The deterministic match and the classifier's homework
    // flag decide here, before the resolver; nothing the model says can turn it off.
    const workId = info.context.workId ?? null
    // A photo of an open worksheet is about that worksheet: each attachment's text is checked
    // like a message of its own.
    const attachmentText = info.files.map(file => ({ role: 'user', text: file.text.slice(0, ATTACHMENT_MATCH_CHARS) }))
    const matches = matchOpenWork({ prompt: request.message, history: [...history, ...attachmentText], workId }, await loadOpenWork(user))
    const hint = matches.length > 0 || scope.homework === true

    // 3. Resolve, from handles and titles only.
    const [work, items] = await loadOwnLists()
    const subjects = info.subjects.map((subject, index) => ({ ref: `S${index + 1}`, subject }))
    let output
    try {
      output = await meter(() => resolveStudentMessage({
        language, today: new Date().toISOString().slice(0, 10), message: request.message, history,
        subjects: subjects.map(s => ({ ref: s.ref, label: s.subject })),
        selectedSubject: subjects.find(s => s.subject === info.context.subject)?.ref ?? null,
        section: info.section ? { title: info.section.title } : null,
        work: work.map(w => ({ ref: w.ref, kind: w.kind, title: w.title, status: w.done ? 'entregado' : 'pendiente', due: w.due })),
        studyItems: items.map(i => ({ ref: i.ref, kind: i.kind, title: i.title, fromThisChat: i.fromThisChat })),
        files: info.files.map((file, index) => ({ ref: `A${index + 1}`, filename: file.filename })),
      }))
    } catch {
      output = null
    }
    if (!output) return failTurn(user, turnId, request, 'resolver_invalid', copy.failed, info)
    if (openOnly) {
      // Allowed only to open their own work, so only the resolver's open actions are bound. Filtering
      // after binding let a clarification through: a refused question the resolver turned into
      // "¿De qué materia?" kept going instead of staying refused.
      const opens = output.kind === 'actions' ? output.actions.filter(action => OPEN_INTENTS.has(action.intent)) : []
      if (!opens.length) {
        // The turn id and what the resolver returned only, never the message.
        log.info('student_assistant.open_only_refused', { turnId, resolved: output.kind })
        return failTurn(user, turnId, request, 'out_of_scope', copy.outOfScope, info)
      }
      output = { ...output, kind: 'actions' as const, actions: opens }
    }

    // 4. Bind with the server's own rules.
    const binding = bindStudentActions(output, {
      language, subjects, selectedSubject: info.context.subject ?? null, section: info.section,
      work: work.map(w => ({ ref: w.ref, kind: w.kind, id: w.id, title: w.title })), contextWork: info.contextWork, items,
      hint, workIds: matches.map(m => m.item.id), generalEducation: 'generalEducation' in scope && scope.generalEducation === true,
      allowExternal: request.allowExternal !== false,
      libraryTopics: scope.topics ?? [],
      message: request.message,
      files: info.files.map(file => ({ id: file.id, filename: file.filename })),
    })
    if (openOnly && binding.kind === 'actions') {
      binding.actions = binding.actions.filter(action => OPEN_INTENTS.has(action.intent))
      if (!binding.actions.length) return failTurn(user, turnId, request, 'out_of_scope', copy.outOfScope, info)
    }
    // Monitor sees the question under the closest agent, with a subject whenever there is one to give.
    const first = binding.kind === 'actions' ? binding.actions[0] : undefined
    const subject = scope.subject ?? info.context.subject ?? first?.subject ?? matches[0]?.item.subject ?? null
    await db.run('UPDATE prompt_logs SET agent = ?, subject = ? WHERE id = ?', [promptAgentFor(first), subject, turnId])

    if (binding.kind === 'clarify') {
      await db.run(`UPDATE assistant_turns SET status = 'clarify', clarification_json = ?, updated_at = ? WHERE id = ?`, [JSON.stringify(binding.clarification), now(), turnId])
      await db.run('UPDATE prompt_logs SET response_preview = ? WHERE id = ?', [binding.clarification.question.slice(0, 300), turnId])
      await appendAssistantExchange(user, request.chatId, { prompt: request.message, reply: binding.clarification.question, turnId, classId: null, meta: chatMeta(request, info) })
      return
    }
    const actionIds = await insertActions(turnId, binding.actions.map(action => ({ intent: action.intent, params: action })))
    await db.run(`UPDATE assistant_turns SET status = 'executing', updated_at = ? WHERE id = ?`, [now(), turnId])
    await appendAssistantExchange(user, request.chatId, { prompt: request.message, reply: copy.working, turnId, classId: null, meta: chatMeta(request, info) })
    await runActions(user, turnId, actionIds, { language, history, message: request.message, workId, chatId: request.chatId })
  } finally {
    await db.run('UPDATE assistant_turns SET tokens_used = tokens_used + ? WHERE id = ?', [usage.tokens, turnId])
  }
}

type RunContext = { language: 'es' | 'en'; history: History; message: string; workId: string | null; chatId: string }

async function runActions(user: JWTPayload, turnId: string, actionIds: string[], ctx: RunContext) {
  await runActionsWithinBudget(turnId, actionIds, id => runClaimedAction<StudentBoundAction>(id, {
    logLabel: 'student-assistant',
    execute: (intent, action) => STUDENT_EXECUTORS[intent as StudentIntent](action, { user, actionId: id, language: ctx.language, history: ctx.history, message: ctx.message, workId: ctx.workId }),
  }), () => settleTurn(user, turnId, ctx.chatId))
}

/**
 * Once a turn settles: a turn that made or answered nothing gives its prompt back;
 * otherwise the log keeps the answer preview (never a study item) for Monitor, and the
 * chat keeps the answer so the next turn has it as context.
 */
async function settleTurn(user: JWTPayload, turnId: string, chatId: string) {
  const record = await loadTurnRecord(user, 'estudiante', turnId)
  if (!record) return
  const actions = record.actions.map(toAction)
  const completed = actions.filter(a => a.status === 'completed')
  if (!completed.length) {
    await refundPrompt(turnId)
    return
  }
  const text = completed.map(a => a.result?.answer?.text).find(Boolean) ?? ''
  const tokens = await db.query(`SELECT t.tokens_used + COALESCE((SELECT SUM(a.tokens_used) FROM assistant_actions a WHERE a.turn_id = t.id), 0) AS n
    FROM assistant_turns t WHERE t.id = ?`).get(turnId) as { n: number } | null
  await db.run('UPDATE prompt_logs SET response_preview = ?, tokens_used = ? WHERE id = ?', [text.slice(0, 300), Number(tokens?.n ?? 0), turnId])
  if (text) await setAssistantReply(user, chatId, turnId, text.slice(0, 6000))
}

/** Puts back the prompt a failed turn gave up, before trying it again. */
async function reserveAgain(user: JWTPayload, turnId: string, message: string, subject: string | null) {
  const held = await db.query('SELECT id FROM prompt_logs WHERE id = ?').get(turnId)
  if (held) return
  const limits = await getStudentLimits(user)
  if (!limits.isEnabled) throw new AssistantError(403, 'ai_disabled', 'El uso de IA está deshabilitado por tu maestro en este momento')
  const reservation = await reservePrompt(user, limits, { id: turnId, agent: 'explica', subject, prompt: message })
  if (!reservation.ok) throw new AssistantError(429, 'daily_limit', reservation.body.error, { limitReached: true })
}

/**
 * Retries a turn under the same ids. A refusal is final; a failed resolution is resolved
 * again and failed actions run again, each costing the prompt the failure gave back.
 */
export async function retryStudentTurn(user: JWTPayload, turnId: string): Promise<StudentAssistantTurn | null> {
  const turn = await loadTurn(user, turnId)
  if (!turn) return null
  if (turn.errorCode === 'out_of_scope') return turn
  const row = await db.query('SELECT chat_id, message, language, context_json, file_ids_json FROM assistant_turns WHERE id = ?').get(turnId) as
    { chat_id: string; message: string; language: 'es' | 'en'; context_json: string | null; file_ids_json: string | null }
  const fileIds = storedFileIds(row.file_ids_json)
  const context = storedTurnContext<StudentAssistantContext>(row.context_json, turnId)
  const request: StudentAssistantRequest = {
    clientMessageId: turn.clientMessageId, chatId: row.chat_id, message: row.message, language: row.language,
    ...(context.subject ? { subject: context.subject } : {}), ...(context.sectionId ? { sectionId: context.sectionId } : {}),
    ...(context.contextKey ?? (context.workId ? `work:${context.workId}` : undefined) ? { contextKey: context.contextKey ?? `work:${context.workId}` } : {}),
    ...(fileIds.length ? { fileIds } : {}),
    ...(context.allowExternal !== undefined ? { allowExternal: context.allowExternal } : {}),
  }
  if (turn.status === 'failed' && turn.actions.length === 0) {
    const info = await checkContext(user, request)
    await reserveAgain(user, turnId, logPrompt(row.message, info.files), context.subject ?? null)
    const reset = await db.query(`UPDATE assistant_turns SET status = 'resolving', error_code = NULL, updated_at = ? WHERE id = ? AND status = 'failed' RETURNING id`).get(now(), turnId)
    if (reset) await resolveAndRun(user, turnId, request, info)
    return loadTurn(user, turnId)
  }
  const retry = turn.actions.filter(action => action.status === 'failed' && action.retryable).map(action => action.id)
  if (!retry.length) return turn
  await reserveAgain(user, turnId, fileIds.length ? `${row.message} ${UPLOAD_PROMPT_LOG}` : row.message, context.subject ?? null)
  await reopenActions(turnId, retry)
  await runActions(user, turnId, retry, { language: row.language, history: await conversation(user, row.chat_id), message: row.message, workId: context.workId ?? null, chatId: row.chat_id })
  return loadTurn(user, turnId)
}
