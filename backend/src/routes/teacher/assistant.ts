import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import type { AppEnv } from '../../middleware/auth'
import { aiRateLimit } from '../../middleware/rateLimit'
import { ChatRequestError } from '../../services/chatHistory'
import { AssistantError, getTurn, listTurns, retryTurn, runTurn } from '../../services/assistant/turns'
import type { AssistantTurn, AssistantTurnResponse, AssistantTurnsResponse } from '@shared/assistant/contract'

/** The teacher assistant. Turns that finish within the inline budget return 200; the rest 202 and are polled. */
export const assistantRoutes = new Hono<AppEnv>()

const settled = (turn: AssistantTurn) => turn.status !== 'resolving' && turn.status !== 'executing'
const respond = (c: Context<AppEnv>, turn: AssistantTurn) => c.json<AssistantTurnResponse>({ turn }, settled(turn) ? 200 : 202)

function failure(c: Context<AppEnv>, error: unknown) {
  if (error instanceof AssistantError) return c.json({ error: error.message, errorCode: error.code }, error.status)
  if (error instanceof ChatRequestError) return c.json({ error: error.message, errorCode: 'chat_not_found' }, error.status)
  throw error
}

assistantRoutes.post('/assistant', aiRateLimit(), bodyLimit({ maxSize: 32_000, onError: c => c.json({ error: 'Mensaje demasiado largo', errorCode: 'assistant_invalid' }, 413) }), async c => {
  const body = await c.req.json().catch(() => null)
  try {
    return respond(c, await runTurn(c.get('user'), body))
  } catch (error) { return failure(c, error) }
})

assistantRoutes.get('/assistant/turns', async c => {
  const chatId = c.req.query('chatId')
  if (!chatId) return c.json({ error: 'Conversación requerida', errorCode: 'assistant_invalid' }, 400)
  return c.json<AssistantTurnsResponse>({ turns: await listTurns(c.get('user'), chatId) })
})

assistantRoutes.get('/assistant/turns/:id', async c => {
  const turn = await getTurn(c.get('user'), c.req.param('id'))
  return turn ? respond(c, turn) : c.json({ error: 'No encontrado', errorCode: 'turn_not_found' }, 404)
})

assistantRoutes.post('/assistant/turns/:id/retry', aiRateLimit(), async c => {
  try {
    const turn = await retryTurn(c.get('user'), c.req.param('id'))
    return turn ? respond(c, turn) : c.json({ error: 'No encontrado', errorCode: 'turn_not_found' }, 404)
  } catch (error) { return failure(c, error) }
})
