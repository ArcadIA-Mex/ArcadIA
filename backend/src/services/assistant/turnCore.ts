import { parseStoredJson } from '../../utils/storedJson'
import { db } from '../../db/runtime'
import { newId } from '../../utils/id'
import { withLease } from '../workLease'
import { withAIMeter, type AIUsage } from '../openai'
import type { ActionStatus, TurnStatus } from '@shared/assistant/contract'
import { ActionFailure, isRetryable, type ActionResult } from './executors'
import { errorName, log } from '../../utils/logger'

/**
 * The role-generic half of the assistant: how turns and actions are stored, claimed,
 * kept alive, timed out and retried. The teacher and student assistants each bring their
 * own context, resolver, binding and executors, and share everything here.
 */

export type AssistantRole = 'docente' | 'estudiante'

export class AssistantError extends Error {
  constructor(readonly status: 400 | 403 | 404 | 409 | 429, readonly code: string, message: string, readonly extra: Record<string, unknown> = {}) {
    super(message)
    this.name = 'AssistantError'
  }
}

export interface TurnRow {
  id: string; chat_id: string; client_message_id: string; message: string; class_id: string | null; language: 'es' | 'en'
  status: TurnStatus; clarification_json: string | null; error_code: string | null; created_at: number; updated_at: number
  file_ids_json: string | null
  context_json: string | null
}
export interface ActionRow {
  id: string; ordinal: number; intent: string; params_json: string; status: ActionStatus
  result_json: string | null; error_code: string | null; heartbeat_at: number | null
}
/** What a settled action stored besides its status and error code. */
export interface StoredOutcome<R = ActionResult> {
  result?: R
  errorParams?: Record<string, string | number>
  suggestions?: string[]
  retryable?: boolean
}

export const ID = /^[A-Za-z0-9_-]{8,100}$/
export const CHAT_ID = /^[a-zA-Z0-9_-]{1,100}$/
/** A turn or action untouched for this long was cut off by a restart. */
export const STALE_SECONDS = 180
export const now = () => Math.floor(Date.now() / 1000)
const inlineBudget = () => Number(process.env.ASSISTANT_INLINE_BUDGET_MS) || 20_000

const TURN_COLUMNS = 'id, chat_id, client_message_id, message, class_id, language, status, clarification_json, error_code, created_at, updated_at, file_ids_json, context_json'

/** The fields every role's action card shares, read from a stored action. */
export function storedAction<R>(row: ActionRow) {
  const outcome = row.result_json ? JSON.parse(row.result_json) as StoredOutcome<R> : {}
  return {
    id: row.id,
    ordinal: Number(row.ordinal),
    status: row.status,
    ...(outcome.result ? { result: outcome.result } : {}),
    ...(row.error_code ? { errorCode: row.error_code } : {}),
    ...(outcome.errorParams ? { errorParams: outcome.errorParams } : {}),
    ...(outcome.suggestions?.length ? { suggestions: outcome.suggestions } : {}),
    retryable: row.status === 'failed' && !!outcome.retryable,
  }
}

/**
 * A turn of this user, school and role, with its actions, after cutting off work a
 * restart left behind. Null for anyone else's turn.
 */
export async function loadTurnRecord(owner: { sub: string; schoolId: string }, role: AssistantRole, turnId: string) {
  const turn = await db.query(`SELECT ${TURN_COLUMNS} FROM assistant_turns WHERE id = ? AND user_id = ? AND school_id = ? AND role = ?`)
    .get(turnId, owner.sub, owner.schoolId, role) as TurnRow | null
  if (!turn) return null
  await expireStaleWork(turn.id)
  const fresh = await db.query('SELECT status, error_code FROM assistant_turns WHERE id = ?').get(turn.id) as Pick<TurnRow, 'status' | 'error_code'>
  const actions = await db.query(`SELECT id, ordinal, intent, params_json, status, result_json, error_code, heartbeat_at
    FROM assistant_actions WHERE turn_id = ? ORDER BY ordinal`).all(turn.id) as ActionRow[]
  return { turn, status: fresh.status, errorCode: fresh.error_code, actions }
}

export async function turnIdsForChat(owner: { sub: string; schoolId: string }, role: AssistantRole, chatId: string) {
  const rows = await db.query(`SELECT id FROM assistant_turns WHERE user_id = ? AND school_id = ? AND role = ? AND chat_id = ?
    ORDER BY created_at, id LIMIT 100`).all(owner.sub, owner.schoolId, role, chatId) as Array<{ id: string }>
  return rows.map(row => row.id)
}

/** Work cut off by a restart becomes a retryable failure instead of spinning forever. */
export async function expireStaleWork(turnId: string) {
  const cutoff = now() - STALE_SECONDS
  const outcome = JSON.stringify({ retryable: true } satisfies StoredOutcome)
  await db.run(`UPDATE assistant_actions SET status = 'failed', error_code = 'interrupted', result_json = ?, claim_token = NULL, updated_at = ?
    WHERE turn_id = ? AND status = 'processing' AND COALESCE(heartbeat_at, 0) < ?`, [outcome, now(), turnId, cutoff])
  await db.run(`UPDATE assistant_turns SET status = 'failed', error_code = 'interrupted', updated_at = ?
    WHERE id = ? AND status = 'resolving' AND updated_at < ?`, [now(), turnId, cutoff])
  await finishTurnIfSettled(turnId)
}

export async function finishTurnIfSettled(turnId: string) {
  await db.run(`UPDATE assistant_turns SET status = 'done', updated_at = ? WHERE id = ? AND status = 'executing'
    AND NOT EXISTS (SELECT 1 FROM assistant_actions WHERE turn_id = ? AND status IN ('pending', 'processing'))`, [now(), turnId, turnId])
}

/** The turn this user already sent with this clientMessageId, if any. */
export async function turnForMessage(userId: string, clientMessageId: string) {
  const row = await db.query('SELECT id FROM assistant_turns WHERE user_id = ? AND client_message_id = ?').get(userId, clientMessageId) as { id: string } | null
  return row?.id ?? null
}

/** Turns of this user still resolving or executing, not counting ones a restart cut off. */
export async function turnsInFlight(userId: string) {
  const row = await db.query(`SELECT COUNT(*) AS n FROM assistant_turns WHERE user_id = ? AND status IN ('resolving', 'executing') AND updated_at > ?`)
    .get(userId, now() - STALE_SECONDS) as { n: number }
  return Number(row.n)
}

export async function insertActions(turnId: string, actions: Array<{ intent: string; params: unknown }>) {
  const time = now()
  const ids: string[] = []
  for (const [ordinal, action] of actions.entries()) {
    const id = newId()
    ids.push(id)
    await db.run(`INSERT INTO assistant_actions (id, turn_id, ordinal, intent, params_json, status, attempts, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 'pending', 0, ?, ?)`, [id, turnId, ordinal, action.intent, JSON.stringify(action.params), time, time])
  }
  return ids
}

/**
 * Runs actions one at a time (the AI queue is shared) and returns when they finish or the
 * inline budget runs out; past the budget the work keeps going and the client polls.
 * `afterSettled` runs once the turn is settled, inline or in the background.
 */
export async function runActionsWithinBudget(turnId: string, actionIds: string[], run: (actionId: string) => Promise<void>, afterSettled?: () => Promise<void>) {
  const work = (async () => {
    for (const id of actionIds) await run(id)
    await finishTurnIfSettled(turnId)
    await afterSettled?.()
  })().catch(error => log.error('assistant.turn_failed', { turnId, error }))
  let timer: ReturnType<typeof setTimeout> | undefined
  await Promise.race([work, new Promise(resolve => { timer = setTimeout(resolve, inlineBudget()) })])
  clearTimeout(timer)
}

/**
 * Claims a pending action, runs it under a heartbeat lease and stores the outcome. A
 * `precheck` can settle the action as failed without running it (a daily cap, say).
 */
export async function runClaimedAction<P>(actionId: string, opts: {
  execute: (intent: string, params: P) => Promise<unknown>
  precheck?: (intent: string) => Promise<{ code: string; outcome: StoredOutcome } | null>
  logLabel?: string
}) {
  const claim = newId()
  const claimed = await db.query(`UPDATE assistant_actions SET status = 'processing', claim_token = ?, attempts = attempts + 1, heartbeat_at = ?, updated_at = ?
    WHERE id = ? AND status = 'pending' RETURNING intent, params_json`).get(claim, now(), now(), actionId) as Pick<ActionRow, 'intent' | 'params_json'> | null
  if (!claimed) return
  const params = JSON.parse(claimed.params_json) as P
  const renew = async () => !!await db.query(`UPDATE assistant_actions SET heartbeat_at = ? WHERE id = ? AND claim_token = ? RETURNING id`).get(now(), actionId, claim)
  const usage: AIUsage = { tokens: 0, calls: 0 }
  const settle = (status: ActionStatus, errorCode: string | null, outcome: StoredOutcome<unknown>) =>
    db.run(`UPDATE assistant_actions SET status = ?, error_code = ?, result_json = ?, claim_token = NULL, updated_at = ?, tokens_used = tokens_used + ?
      WHERE id = ? AND claim_token = ?`, [status, errorCode, JSON.stringify(outcome), now(), usage.tokens, actionId, claim])
  const stop = await opts.precheck?.(claimed.intent)
  if (stop) {
    await settle('failed', stop.code, stop.outcome)
    return
  }
  await withLease(renew, async () => {
    try {
      const result = await withAIMeter(usage, () => opts.execute(claimed.intent, params))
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
        log.error('assistant.action_failed', { assistant: opts.logLabel ?? 'assistant', actionId, intent: claimed.intent, errorClass: errorName(error) })
        await settle('failed', 'generation_failed', { retryable: true })
      }
    }
  })
}

/** Puts failed retryable actions back to pending and the turn back to executing. */
export async function reopenActions(turnId: string, actionIds: string[]) {
  for (const id of actionIds) {
    await db.run(`UPDATE assistant_actions SET status = 'pending', error_code = NULL, result_json = NULL, updated_at = ? WHERE id = ? AND status = 'failed'`, [now(), id])
  }
  await db.run(`UPDATE assistant_turns SET status = 'executing', updated_at = ? WHERE id = ?`, [now(), turnId])
}

/**
 * A turn's stored context (`context_json`): the student's subject, section and switch, or the
 * teacher's switch. One parser for both assistants; an unreadable row is logged and read as empty.
 */
export function storedTurnContext<T extends object>(json: string | null, turnId: string): Partial<T> {
  const value = parseStoredJson<unknown>(json, {}, { table: 'assistant_turns', rowId: turnId })
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Partial<T> : {}
}
