import { db } from '../../db/runtime'
import { classLabel } from '@shared/classes/classLabel'
import { newId } from '../../utils/id'
import type { JWTPayload } from '../../utils/jwt'
import { appendAssistantExchange, getChat } from '../chatHistory'
import { withLease } from '../workLease'
import { withAIMeter, type AIUsage } from '../openai'
import { mexicoDayStart } from '../../utils/calendar'
import { fileOwnerOf, parseFileIds } from '../fileGrounding'
import { loadFileTexts } from '../userFiles'
import type { ActionStatus, AssistantAction, AssistantIntent, AssistantRequest, AssistantTurn, Clarification, EditableRef, TurnStatus } from '@shared/assistant/contract'
import { ASSISTANT_LIMITS } from '@shared/assistant/contract'
import { bindActions, type BoundAction, type ResourceHandle } from './binding'
import { ActionFailure, TEACHER_EXECUTORS, isRetryable, type ActionResult } from './executors'
import { resolveMessage } from './resolver'

/**
 * Runs teacher assistant turns: one message, resolved into up to three actions that each
 * create, answer or explain. Every query is scoped to the signed-in teacher and school.
 */

type Owner = Pick<JWTPayload, 'sub' | 'schoolId'>

export class AssistantError extends Error {
  constructor(readonly status: 400 | 404 | 409 | 429, readonly code: string, message: string) {
    super(message)
    this.name = 'AssistantError'
  }
}

interface TurnRow {
  id: string; chat_id: string; client_message_id: string; message: string; class_id: string | null; language: 'es' | 'en'
  status: TurnStatus; clarification_json: string | null; error_code: string | null; created_at: number; updated_at: number
  file_ids_json: string | null
}
interface ActionRow {
  id: string; ordinal: number; intent: AssistantIntent; params_json: string; status: ActionStatus
  result_json: string | null; error_code: string | null; heartbeat_at: number | null
}
interface StoredOutcome {
  result?: ActionResult
  errorParams?: Record<string, string | number>
  suggestions?: string[]
  retryable?: boolean
}

const ID = /^[A-Za-z0-9_-]{8,100}$/
const CHAT_ID = /^[a-zA-Z0-9_-]{1,100}$/
/** A turn or action untouched for this long was cut off by a restart. */
const STALE_SECONDS = 180
const MAX_TURNS_IN_FLIGHT = 2
const now = () => Math.floor(Date.now() / 1000)
const inlineBudget = () => Number(process.env.ASSISTANT_INLINE_BUDGET_MS) || 20_000

/**
 * Cost guards, per teacher per Mexico City day. Every message costs one resolver call;
 * creations cost the most, so they get their own, lower cap.
 */
const dailyMessages = () => Number(process.env.ASSISTANT_DAILY_MESSAGES) || 150
const dailyCreations = () => Number(process.env.ASSISTANT_DAILY_CREATIONS) || 30
/** Everything that generates content counts, edits included: they cost as much as a creation. */
const CREATION_INTENTS: AssistantIntent[] = ['create_assignment', 'create_quiz', 'create_lesson_plan', 'edit_resource']
/** How many drafts and lesson plans the resolver can refer to as R1, R2… */
const RECENT_RESOURCES = 8

// ── Reading turns ────────────────────────────────────────────────────────────

function toAction(row: ActionRow): AssistantAction {
  const params = JSON.parse(row.params_json) as BoundAction
  const outcome = row.result_json ? JSON.parse(row.result_json) as StoredOutcome : {}
  return {
    id: row.id,
    ordinal: Number(row.ordinal),
    intent: row.intent,
    status: row.status,
    assumptions: {
      ...(params.classId ? { classId: params.classId } : {}), ...(params.classLabel ? { classLabel: params.classLabel } : {}),
      ...(params.topic ? { topic: params.topic } : {}), ...(params.questionCount ? { questionCount: params.questionCount } : {}),
      ...(params.fileNames?.length ? { files: params.fileNames } : {}), ...(params.resourceTitle ? { resourceTitle: params.resourceTitle } : {}),
      ...(params.minutes ? { minutes: params.minutes } : {}),
    },
    ...(outcome.result ? { result: outcome.result } : {}),
    ...(row.error_code ? { errorCode: row.error_code } : {}),
    ...(outcome.errorParams ? { errorParams: outcome.errorParams } : {}),
    ...(outcome.suggestions?.length ? { suggestions: outcome.suggestions } : {}),
    retryable: row.status === 'failed' && !!outcome.retryable,
  }
}

/** The ids stored with a turn, in the order they were attached. */
const storedFileIds = (json: string | null): string[] => {
  if (!json) return []
  try { const ids = JSON.parse(json); return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [] } catch { return [] }
}

/** Filenames of a turn's files that are still the teacher's; a deleted file drops out. */
async function turnFiles(owner: Owner, ids: string[]) {
  if (!ids.length) return []
  const rows = await db.query(`SELECT id, filename FROM user_files WHERE user_id = ? AND school_id = ? AND id IN (${ids.map(() => '?').join(', ')})`)
    .all(owner.sub, owner.schoolId, ...ids) as Array<{ id: string; filename: string }>
  const byId = new Map(rows.map(row => [row.id, row.filename]))
  return ids.flatMap(id => byId.has(id) ? [{ id, filename: byId.get(id)! }] : [])
}

async function loadTurn(owner: Owner, turnId: string): Promise<AssistantTurn | null> {
  const turn = await db.query(`SELECT id, chat_id, client_message_id, message, class_id, language, status, clarification_json, error_code, created_at, updated_at, file_ids_json
    FROM assistant_turns WHERE id = ? AND user_id = ? AND school_id = ? AND role = 'docente'`).get(turnId, owner.sub, owner.schoolId) as TurnRow | null
  if (!turn) return null
  await expireStaleWork(turn)
  const fresh = await db.query('SELECT status, error_code FROM assistant_turns WHERE id = ?').get(turn.id) as Pick<TurnRow, 'status' | 'error_code'>
  const actions = await db.query(`SELECT id, ordinal, intent, params_json, status, result_json, error_code, heartbeat_at
    FROM assistant_actions WHERE turn_id = ? ORDER BY ordinal`).all(turn.id) as ActionRow[]
  const files = await turnFiles(owner, storedFileIds(turn.file_ids_json))
  return {
    id: turn.id,
    chatId: turn.chat_id,
    clientMessageId: turn.client_message_id,
    message: turn.message,
    status: fresh.status,
    ...(turn.clarification_json ? { clarification: JSON.parse(turn.clarification_json) as Clarification } : {}),
    actions: actions.map(toAction),
    ...(files.length ? { files } : {}),
    ...(fresh.error_code ? { errorCode: fresh.error_code } : {}),
    createdAt: Number(turn.created_at),
  }
}

/** Work cut off by a restart becomes a retryable failure instead of spinning forever. */
async function expireStaleWork(turn: TurnRow) {
  const cutoff = now() - STALE_SECONDS
  const outcome = JSON.stringify({ retryable: true } satisfies StoredOutcome)
  await db.run(`UPDATE assistant_actions SET status = 'failed', error_code = 'interrupted', result_json = ?, claim_token = NULL, updated_at = ?
    WHERE turn_id = ? AND status = 'processing' AND COALESCE(heartbeat_at, 0) < ?`, [outcome, now(), turn.id, cutoff])
  await db.run(`UPDATE assistant_turns SET status = 'failed', error_code = 'interrupted', updated_at = ?
    WHERE id = ? AND status = 'resolving' AND updated_at < ?`, [now(), turn.id, cutoff])
  await finishTurnIfSettled(turn.id)
}

async function finishTurnIfSettled(turnId: string) {
  await db.run(`UPDATE assistant_turns SET status = 'done', updated_at = ? WHERE id = ? AND status = 'executing'
    AND NOT EXISTS (SELECT 1 FROM assistant_actions WHERE turn_id = ? AND status IN ('pending', 'processing'))`, [now(), turnId, turnId])
}

export async function getTurn(owner: Owner, turnId: string) {
  return loadTurn(owner, turnId)
}

export async function listTurns(owner: Owner, chatId: string) {
  const rows = await db.query(`SELECT id FROM assistant_turns WHERE user_id = ? AND school_id = ? AND role = 'docente' AND chat_id = ?
    ORDER BY created_at, id LIMIT 100`).all(owner.sub, owner.schoolId, chatId) as Array<{ id: string }>
  const turns: AssistantTurn[] = []
  for (const row of rows) {
    const turn = await loadTurn(owner, row.id)
    if (turn) turns.push(turn)
  }
  return turns
}

// ── Running turns ────────────────────────────────────────────────────────────

function parseRequest(body: unknown): AssistantRequest {
  const value = body !== null && typeof body === 'object' ? body as Record<string, unknown> : {}
  const message = typeof value.message === 'string' ? value.message.trim() : ''
  if (typeof value.clientMessageId !== 'string' || !ID.test(value.clientMessageId)) throw new AssistantError(400, 'assistant_invalid', 'Mensaje inválido')
  if (typeof value.chatId !== 'string' || !CHAT_ID.test(value.chatId)) throw new AssistantError(400, 'assistant_invalid', 'Conversación inválida')
  if (!message || message.length > ASSISTANT_LIMITS.messageChars) throw new AssistantError(400, 'assistant_invalid', 'Mensaje inválido')
  if (value.classId !== undefined && (typeof value.classId !== 'string' || !value.classId)) throw new AssistantError(400, 'assistant_invalid', 'Clase inválida')
  const fileIds = parseFileIds(value.fileIds)
  if (!fileIds || fileIds.length > ASSISTANT_LIMITS.files) throw new AssistantError(400, 'assistant_invalid', 'Archivos inválidos')
  return {
    clientMessageId: value.clientMessageId, chatId: value.chatId, message,
    ...(value.classId ? { classId: value.classId as string } : {}),
    ...(fileIds.length ? { fileIds } : {}),
    language: value.language === 'en' ? 'en' : 'es',
  }
}

type AttachedFile = { ref: string; id: string; filename: string }

/**
 * The teacher's own ready files, as A1, A2… for the resolver. Anything else is a 404 before
 * any model call. Only ids and filenames leave here: the text stays with the generators.
 */
async function attachedFiles(user: JWTPayload, ids: string[]): Promise<AttachedFile[]> {
  if (!ids.length) return []
  const { files, missing } = await loadFileTexts(fileOwnerOf(user), ids)
  if (missing.length) throw new AssistantError(404, 'file_not_found', 'Archivo no encontrado')
  return files.map((file, index) => ({ ref: `A${index + 1}`, id: file.id, filename: file.filename }))
}

async function teacherClasses(owner: Owner, language: 'es' | 'en') {
  const rows = await db.query(`SELECT id, grade, group_name, subject FROM classes
    WHERE teacher_id = ? AND school_id = ? AND is_active = 1 ORDER BY grade, group_name, subject`).all(owner.sub, owner.schoolId) as
    Array<{ id: string; grade: number; group_name: string; subject: string }>
  return rows.map((cls, index) => ({ ref: `C${index + 1}`, id: cls.id, label: classLabel(cls, language) }))
}

/**
 * The drafts and lesson plans the teacher can refer to, as R1, R2… The ones this
 * conversation made come first, newest first, so "agrégale cinco preguntas" finds them.
 */
async function recentResources(owner: Owner, chatId: string): Promise<ResourceHandle[]> {
  const made = new Set<string>()
  const results = await db.query(`SELECT a.result_json FROM assistant_actions a JOIN assistant_turns t ON t.id = a.turn_id
    WHERE t.user_id = ? AND t.school_id = ? AND t.role = 'docente' AND t.chat_id = ? AND a.status = 'completed' AND a.result_json IS NOT NULL`)
    .all(owner.sub, owner.schoolId, chatId) as Array<{ result_json: string }>
  for (const row of results) {
    try {
      const resource = (JSON.parse(row.result_json) as StoredOutcome).result?.resource
      if (resource && 'id' in resource) made.add(`${resource.type}:${resource.id}`)
    } catch { /* an unreadable result names nothing */ }
  }
  const drafts = await db.query(`SELECT id, kind, title, updated_at FROM assessment_drafts WHERE teacher_id = ? AND school_id = ? AND status = 'draft'
    ORDER BY updated_at DESC, id DESC LIMIT 20`).all(owner.sub, owner.schoolId) as Array<{ id: string; kind: string; title: string; updated_at: number }>
  const plans = await db.query(`SELECT id, title, updated_at FROM lesson_plans WHERE teacher_id = ? AND school_id = ?
    ORDER BY updated_at DESC, id DESC LIMIT 20`).all(owner.sub, owner.schoolId) as Array<{ id: string; title: string; updated_at: number }>
  const items = [
    ...drafts.map(d => ({ resource: { type: 'assessment_draft', kind: d.kind, id: d.id } as EditableRef, title: d.title, time: Number(d.updated_at) })),
    ...plans.map(p => ({ resource: { type: 'lesson_plan', id: p.id } as EditableRef, title: p.title, time: Number(p.updated_at) })),
  ].map(item => ({ ...item, fromThisChat: made.has(`${item.resource.type}:${item.resource.id}`) }))
    .sort((a, b) => Number(b.fromThisChat) - Number(a.fromThisChat) || b.time - a.time)
    .slice(0, RECENT_RESOURCES)
  return items.map((item, index) => ({ ref: `R${index + 1}`, resource: item.resource, title: item.title.slice(0, 100), fromThisChat: item.fromThisChat }))
}

/** How the resolver names a resource's type. */
const resourceType = (ref: EditableRef) => ref.type === 'lesson_plan' ? 'plan_de_clase' : ref.kind

async function conversation(owner: JWTPayload, chatId: string) {
  const chat = await getChat(owner, chatId)
  const messages = (chat?.messages ?? []) as Array<{ role: 'user' | 'assistant'; text: string }>
  return messages.slice(-10).map(message => ({ role: message.role, text: String(message.text ?? '').slice(0, 1500) }))
}

const REPLY = {
  es: { working: 'Trabajando en ello.', failed: 'No pude entender la petición. Intenta de nuevo.' },
  en: { working: 'Working on it.', failed: "I couldn't understand that request. Try again." },
} as const

/**
 * Runs a teacher's message. Retrying with the same clientMessageId returns the same turn,
 * never a second set of drafts. Returns once everything finished or the inline budget ran
 * out; in the second case the work keeps going and the client polls the turn.
 */
export async function runTurn(user: JWTPayload, body: unknown): Promise<AssistantTurn> {
  const request = parseRequest(body)
  // Ownership first, before any model call.
  const chatOwner = await db.query('SELECT user_id, school_id FROM chat_conversations WHERE id = ?').get(request.chatId) as { user_id: string; school_id: string } | null
  if (chatOwner && (chatOwner.user_id !== user.sub || chatOwner.school_id !== user.schoolId)) throw new AssistantError(404, 'chat_not_found', 'Conversación no encontrada')
  const classes = await teacherClasses(user, request.language ?? 'es')
  if (request.classId && !classes.some(cls => cls.id === request.classId)) throw new AssistantError(404, 'class_not_found', 'Clase no encontrada')
  const files = await attachedFiles(user, request.fileIds ?? [])

  const existing = await db.query('SELECT id FROM assistant_turns WHERE user_id = ? AND client_message_id = ?').get(user.sub, request.clientMessageId) as { id: string } | null
  if (existing) return (await loadTurn(user, existing.id))!

  const today = await db.query('SELECT COUNT(*) AS n FROM assistant_turns WHERE user_id = ? AND school_id = ? AND created_at >= ?')
    .get(user.sub, user.schoolId, mexicoDayStart()) as { n: number }
  if (Number(today.n) >= dailyMessages()) throw new AssistantError(429, 'assistant_daily_limit', 'Llegaste al límite diario del asistente')

  const inFlight = await db.query(`SELECT COUNT(*) AS n FROM assistant_turns WHERE user_id = ? AND status IN ('resolving', 'executing') AND updated_at > ?`)
    .get(user.sub, now() - STALE_SECONDS) as { n: number }
  if (Number(inFlight.n) >= MAX_TURNS_IN_FLIGHT) throw new AssistantError(409, 'assistant_busy', 'Espera a que terminen tus otras peticiones')

  const turnId = newId()
  const time = now()
  await db.run(`INSERT INTO assistant_turns (id, user_id, school_id, role, chat_id, client_message_id, message, class_id, language, status, created_at, updated_at, file_ids_json)
    VALUES (?, ?, ?, 'docente', ?, ?, ?, ?, ?, 'resolving', ?, ?, ?) ON CONFLICT (user_id, client_message_id) DO NOTHING`,
  [turnId, user.sub, user.schoolId, request.chatId, request.clientMessageId, request.message, request.classId ?? null, request.language, time, time,
    files.length ? JSON.stringify(files.map(file => file.id)) : null])
  const stored = await db.query('SELECT id FROM assistant_turns WHERE user_id = ? AND client_message_id = ?').get(user.sub, request.clientMessageId) as { id: string }
  // A concurrent duplicate won the insert: report its turn instead of running a second one.
  if (stored.id !== turnId) return (await loadTurn(user, stored.id))!

  await resolveAndRun(user, turnId, request, classes, files)
  return (await loadTurn(user, turnId))!
}

async function resolveAndRun(user: JWTPayload, turnId: string, request: AssistantRequest, classes: Awaited<ReturnType<typeof teacherClasses>>, files: AttachedFile[]) {
  const language = request.language ?? 'es'
  const history = await conversation(user, request.chatId)
  const recent = await recentResources(user, request.chatId)
  let output
  const usage: AIUsage = { tokens: 0, calls: 0 }
  try {
    output = await withAIMeter(usage, () => resolveMessage({
      language, today: new Date().toISOString().slice(0, 10), message: request.message, history,
      classes: classes.map(({ ref, label }) => ({ ref, label })),
      selectedClass: classes.find(cls => cls.id === request.classId)?.ref ?? null,
      recentResources: recent.map(item => ({ ref: item.ref, type: resourceType(item.resource), title: item.title, fromThisChat: item.fromThisChat })),
      files: files.map(({ ref, filename }) => ({ ref, filename })),
    }))
  } catch {
    output = null
  } finally {
    await db.run('UPDATE assistant_turns SET tokens_used = tokens_used + ? WHERE id = ?', [usage.tokens, turnId])
  }
  if (!output) {
    await db.run(`UPDATE assistant_turns SET status = 'failed', error_code = 'resolver_invalid', updated_at = ? WHERE id = ?`, [now(), turnId])
    await appendAssistantExchange(user, request.chatId, { prompt: request.message, reply: REPLY[language].failed, turnId, classId: request.classId ?? null })
    return
  }

  const binding = bindActions(output, { language, classes, selectedClassId: request.classId ?? null, files, resources: recent })
  if (binding.kind === 'clarify') {
    await db.run(`UPDATE assistant_turns SET status = 'clarify', clarification_json = ?, updated_at = ? WHERE id = ?`,
      [JSON.stringify(binding.clarification), now(), turnId])
    await appendAssistantExchange(user, request.chatId, { prompt: request.message, reply: binding.clarification.question, turnId, classId: request.classId ?? null })
    return
  }

  const time = now()
  const actionIds: string[] = []
  for (const [ordinal, action] of binding.actions.entries()) {
    const id = newId()
    actionIds.push(id)
    await db.run(`INSERT INTO assistant_actions (id, turn_id, ordinal, intent, params_json, status, attempts, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 'pending', 0, ?, ?)`, [id, turnId, ordinal, action.intent, JSON.stringify(action), time, time])
  }
  await db.run(`UPDATE assistant_turns SET status = 'executing', updated_at = ? WHERE id = ?`, [now(), turnId])
  await appendAssistantExchange(user, request.chatId, { prompt: request.message, reply: REPLY[language].working, turnId, classId: request.classId ?? null })
  await runActionsWithinBudget(user, turnId, actionIds, { language, history, message: request.message })
}

async function runActionsWithinBudget(user: JWTPayload, turnId: string, actionIds: string[], ctx: { language: 'es' | 'en'; history: Array<{ role: 'user' | 'assistant'; text: string }>; message: string }) {
  // Actions run one at a time: the AI queue is shared with students.
  const work = (async () => {
    for (const id of actionIds) await runAction(user, id, ctx)
    await finishTurnIfSettled(turnId)
  })().catch(error => console.error('[assistant] turn failed', { turnId, error: error instanceof Error ? error.message : 'unknown' }))
  let timer: ReturnType<typeof setTimeout> | undefined
  await Promise.race([work, new Promise(resolve => { timer = setTimeout(resolve, inlineBudget()) })])
  clearTimeout(timer)
}

async function runAction(user: JWTPayload, actionId: string, ctx: { language: 'es' | 'en'; history: Array<{ role: 'user' | 'assistant'; text: string }>; message: string }) {
  const claim = newId()
  const claimed = await db.query(`UPDATE assistant_actions SET status = 'processing', claim_token = ?, attempts = attempts + 1, heartbeat_at = ?, updated_at = ?
    WHERE id = ? AND status = 'pending' RETURNING intent, params_json`).get(claim, now(), now(), actionId) as Pick<ActionRow, 'intent' | 'params_json'> | null
  if (!claimed) return
  const action = JSON.parse(claimed.params_json) as BoundAction
  const renew = async () => !!await db.query(`UPDATE assistant_actions SET heartbeat_at = ? WHERE id = ? AND claim_token = ? RETURNING id`).get(now(), actionId, claim)
  const usage: AIUsage = { tokens: 0, calls: 0 }
  const settle = (status: ActionStatus, errorCode: string | null, outcome: StoredOutcome) =>
    db.run(`UPDATE assistant_actions SET status = ?, error_code = ?, result_json = ?, claim_token = NULL, updated_at = ?, tokens_used = tokens_used + ?
      WHERE id = ? AND claim_token = ?`, [status, errorCode, JSON.stringify(outcome), now(), usage.tokens, actionId, claim])
  if (CREATION_INTENTS.includes(claimed.intent) && await creationsToday(user, actionId) >= dailyCreations()) {
    await settle('failed', 'assistant_daily_limit', { errorParams: { limit: dailyCreations() }, retryable: false })
    return
  }
  await withLease(renew, async () => {
    try {
      const result = await withAIMeter(usage, () =>
        TEACHER_EXECUTORS[claimed.intent](action, { owner: user, actionId, language: ctx.language, history: ctx.history, message: ctx.message }))
      await settle('completed', null, { result })
    } catch (error) {
      if (error instanceof ActionFailure) {
        await settle(error.options.unavailable ? 'unavailable' : 'failed', error.code, {
          ...(error.options.result ? { result: error.options.result } : {}),
          ...(error.options.params ? { errorParams: error.options.params } : {}),
          ...(error.options.suggestions ? { suggestions: error.options.suggestions } : {}),
          retryable: error.options.retryable ?? isRetryable(error.code),
        })
      } else {
        console.error('[assistant] action failed', { actionId, intent: claimed.intent, error: error instanceof Error ? error.name : 'unknown' })
        await settle('failed', 'generation_failed', { retryable: true })
      }
    }
  })
}

/** Creations this teacher already made, or has running, today. Failed ones don't count. */
async function creationsToday(owner: Owner, exceptActionId: string) {
  const row = await db.query(`SELECT COUNT(*) AS n FROM assistant_actions a JOIN assistant_turns t ON t.id = a.turn_id
    WHERE t.user_id = ? AND t.school_id = ? AND a.id <> ? AND a.intent IN (${CREATION_INTENTS.map(() => '?').join(', ')})
      AND a.status IN ('completed', 'processing') AND a.created_at >= ?`)
    .get(owner.sub, owner.schoolId, exceptActionId, ...CREATION_INTENTS, mexicoDayStart()) as { n: number }
  return Number(row.n)
}

/**
 * Retries a turn under the same ids: a failed resolution is resolved again, and failed
 * actions run again. Drafts are keyed by action id, so nothing is created twice.
 */
export async function retryTurn(user: JWTPayload, turnId: string): Promise<AssistantTurn | null> {
  const turn = await loadTurn(user, turnId)
  if (!turn) return null
  const row = await db.query('SELECT chat_id, message, class_id, language, file_ids_json FROM assistant_turns WHERE id = ?').get(turnId) as Pick<TurnRow, 'chat_id' | 'message' | 'class_id' | 'language' | 'file_ids_json'>
  const ctx = { language: row.language, history: await conversation(user, row.chat_id), message: row.message }
  if (turn.status === 'failed' && turn.actions.length === 0) {
    const reset = await db.query(`UPDATE assistant_turns SET status = 'resolving', error_code = NULL, updated_at = ? WHERE id = ? AND status = 'failed' RETURNING id`).get(now(), turnId)
    if (reset) {
      const classes = await teacherClasses(user, row.language)
      // The same files as the first try, checked again: one deleted since then fails the retry instead of being skipped.
      let files: AttachedFile[]
      try {
        files = await attachedFiles(user, storedFileIds(row.file_ids_json))
      } catch (error) {
        await db.run(`UPDATE assistant_turns SET status = 'failed', error_code = 'file_not_found', updated_at = ? WHERE id = ?`, [now(), turnId])
        throw error
      }
      await resolveAndRun(user, turnId, { clientMessageId: turn.clientMessageId, chatId: row.chat_id, message: row.message, ...(row.class_id ? { classId: row.class_id } : {}), language: row.language }, classes, files)
    }
    return loadTurn(user, turnId)
  }
  const retry = turn.actions.filter(action => action.status === 'failed' && action.retryable).map(action => action.id)
  if (!retry.length) return turn
  for (const id of retry) {
    await db.run(`UPDATE assistant_actions SET status = 'pending', error_code = NULL, result_json = NULL, updated_at = ? WHERE id = ? AND status = 'failed'`, [now(), id])
  }
  await db.run(`UPDATE assistant_turns SET status = 'executing', updated_at = ? WHERE id = ?`, [now(), turnId])
  await runActionsWithinBudget(user, turnId, retry, ctx)
  return loadTurn(user, turnId)
}
