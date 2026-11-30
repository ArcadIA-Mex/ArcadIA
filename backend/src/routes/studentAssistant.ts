import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import type { AppEnv } from '../middleware/auth'
import { aiRateLimit } from '../middleware/rateLimit'
import { ChatRequestError } from '../services/chatHistory'
import { AssistantError } from '../services/assistant/turnCore'
import { getStudentTurn, listStudentTurns, retryStudentTurn, runStudentTurn, studentQuota } from '../services/assistant/studentTurns'
import type { StudentAssistantTurn, StudentAssistantTurnResponse, StudentAssistantTurnsResponse } from '@shared/assistant/studentContract'

/**
 * The student assistant. Mounted under the student routes, so a teacher gets 403. Turns that
 * finish within the inline budget return 200; the rest 202 and are polled.
 */
export const studentAssistantRoutes = new Hono<AppEnv>()

const settled = (turn: StudentAssistantTurn) => turn.status !== 'resolving' && turn.status !== 'executing'

async function respond(c: Context<AppEnv>, turn: StudentAssistantTurn) {
  return c.json<StudentAssistantTurnResponse>({ turn, quota: await studentQuota(c.get('user')) }, settled(turn) ? 200 : 202)
}

function failure(c: Context<AppEnv>, error: unknown) {
  if (error instanceof AssistantError) return c.json({ error: error.message, errorCode: error.code, ...error.extra }, error.status)
  if (error instanceof ChatRequestError) return c.json({ error: error.message, errorCode: 'chat_not_found' }, error.status)
  throw error
}

studentAssistantRoutes.post('/assistant', aiRateLimit(), bodyLimit({ maxSize: 16_000, onError: c => c.json({ error: 'Mensaje demasiado largo', errorCode: 'assistant_invalid' }, 413) }), async c => {
  const body = await c.req.json().catch(() => null)
  try {
    return await respond(c, await runStudentTurn(c.get('user'), body))
  } catch (error) { return failure(c, error) }
})

studentAssistantRoutes.get('/assistant/turns', async c => {
  const chatId = c.req.query('chatId')
  if (!chatId) return c.json({ error: 'Conversación requerida', errorCode: 'assistant_invalid' }, 400)
  return c.json<StudentAssistantTurnsResponse>({ turns: await listStudentTurns(c.get('user'), chatId) })
})

studentAssistantRoutes.get('/assistant/turns/:id', async c => {
  const turn = await getStudentTurn(c.get('user'), c.req.param('id'))
  return turn ? respond(c, turn) : c.json({ error: 'No encontrado', errorCode: 'turn_not_found' }, 404)
})

studentAssistantRoutes.post('/assistant/turns/:id/retry', aiRateLimit(), async c => {
  try {
    const turn = await retryStudentTurn(c.get('user'), c.req.param('id'))
    return turn ? await respond(c, turn) : c.json({ error: 'No encontrado', errorCode: 'turn_not_found' }, 404)
  } catch (error) { return failure(c, error) }
})
