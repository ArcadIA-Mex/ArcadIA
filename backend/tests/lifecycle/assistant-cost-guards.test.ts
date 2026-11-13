/**
 * Cost guards on the teacher assistant: daily caps per teacher, the lower question cap,
 * and the tokens each turn and action spent.
 */
import { afterEach, beforeEach, expect, test } from 'bun:test'
import { app } from '../../src/index'
import { db } from '../../src/db/client'
import { setAIHandler, type AICallOptions } from '../../src/services/openai'
import { RESOLVER_MARKER } from '../../src/services/assistant/resolver'
import type { AssistantTurn } from '@shared/assistant/contract'
import { defaultReply } from '../helpers/ai'
import { IDS, resetAll, seedCurriculum } from '../helpers/fixtures'
import { asTeacher1, asTeacher2, authed } from '../helpers/auth'

let calls: AICallOptions[] = []
let resolverReply: unknown
const quiz = { intent: 'create_quiz', classRef: 'C1', topic: 'Triángulos y ángulos', instructions: null, questionCount: 3, questionTypes: [] }

/** Every model call reports 7 tokens, so totals are easy to check. */
function installAI() {
  calls = []
  setAIHandler(async opts => {
    calls.push(opts)
    const text = opts.systemPrompt.includes(RESOLVER_MARKER) ? JSON.stringify(resolverReply) : defaultReply(opts)
    return { text, tokensUsed: 7, fromCache: false }
  })
}

let sequence = 0
async function send(token: string, extra: Record<string, unknown> = {}) {
  const res = await app.request('/api/teacher/assistant', authed(token, {
    method: 'POST',
    body: { clientMessageId: `cost-message-${++sequence}`, chatId: 'cost-chat', message: 'Haz un cuestionario de triángulos', classId: IDS.class1, ...extra },
  }))
  return { status: res.status, body: await res.json() as { turn: AssistantTurn; errorCode?: string } }
}
const drafts = () => (db.query('SELECT COUNT(*) AS n FROM assessment_drafts').get() as { n: number }).n

beforeEach(() => {
  resetAll()
  seedCurriculum()
  resolverReply = { kind: 'actions', actions: [quiz] }
  installAI()
})
afterEach(() => {
  delete process.env.ASSISTANT_DAILY_MESSAGES
  delete process.env.ASSISTANT_DAILY_CREATIONS
})

test('the daily message cap stops before any model call, per teacher', async () => {
  process.env.ASSISTANT_DAILY_MESSAGES = '2'
  const token = await asTeacher1()
  expect((await send(token)).status).toBe(200)
  expect((await send(token)).status).toBe(200)
  calls = []
  const third = await send(token)
  expect(third).toMatchObject({ status: 429, body: { errorCode: 'assistant_daily_limit' } })
  expect(calls).toHaveLength(0)
  // Resending a message that already ran still returns it.
  expect((await send(token, { clientMessageId: 'cost-message-1' })).status).toBe(200)
  // Other teachers have their own count.
  const other = await send(await asTeacher2(), { classId: undefined, chatId: 'cost-chat-2' })
  expect(other.status).not.toBe(429)
})

test('the daily creation cap fails the action without generating anything', async () => {
  process.env.ASSISTANT_DAILY_CREATIONS = '1'
  const token = await asTeacher1()
  expect((await send(token)).body.turn.actions[0]?.status).toBe('completed')
  calls = []
  const second = await send(token)
  expect(second.body.turn.actions[0]).toMatchObject({ status: 'failed', errorCode: 'assistant_daily_limit', errorParams: { limit: 1 }, retryable: false })
  expect(calls.filter(call => !call.systemPrompt.includes(RESOLVER_MARKER))).toHaveLength(0)
  expect(drafts()).toBe(1)
  // Answers aren't creations, so they still work.
  resolverReply = { kind: 'actions', actions: [{ ...quiz, intent: 'answer' }] }
  expect((await send(token, { message: '¿Cómo explico ángulos?' })).body.turn.actions[0]?.status).toBe('completed')
})

test('a tarea request never asks for more than the assistant cap, even with a number in the instructions', async () => {
  resolverReply = { kind: 'actions', actions: [{ intent: 'create_assignment', classRef: 'C1', topic: 'Triángulos', instructions: '40 preguntas', questionCount: null, questionTypes: [] }] }
  await send(await asTeacher1(), { message: 'Haz una tarea de 40 preguntas de triángulos' })
  const generation = calls.find(call => call.systemPrompt.includes('tareas ancladas'))!
  expect(generation.userMessage).toContain('genera 10 preguntas')

  resolverReply = { kind: 'actions', actions: [{ intent: 'create_assignment', classRef: 'C1', topic: 'Triángulos', instructions: null, questionCount: 40, questionTypes: [] }] }
  calls = []
  await send(await asTeacher1(), { message: 'Haz una tarea de 40 preguntas' })
  expect(calls.find(call => call.systemPrompt.includes('tareas ancladas'))!.userMessage).toContain('genera 20 preguntas')
})

test('each turn and action records the tokens it spent', async () => {
  const { body } = await send(await asTeacher1())
  const turn = db.query('SELECT tokens_used FROM assistant_turns WHERE id = ?').get(body.turn.id) as { tokens_used: number }
  const action = db.query('SELECT tokens_used FROM assistant_actions WHERE id = ?').get(body.turn.actions[0]!.id) as { tokens_used: number }
  expect(Number(turn.tokens_used)).toBe(7)
  // Quiz generation is at least one model call.
  expect(Number(action.tokens_used) % 7).toBe(0)
  expect(Number(action.tokens_used)).toBeGreaterThanOrEqual(7)
})
