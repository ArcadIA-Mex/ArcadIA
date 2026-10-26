import { Hono } from 'hono'
import { authMiddleware, requireRole, type AppEnv } from '../middleware/auth'
import { getChat, getChatByContext, listChats } from '../services/chatHistory'

export const chatRoutes = new Hono<AppEnv>()
chatRoutes.use('*',authMiddleware)
chatRoutes.use('*',requireRole('estudiante','docente'))
chatRoutes.get('/',async c => {
  const raw = c.req.query('offset') ?? '0'
  if (!/^(0|[1-9][0-9]*)$/.test(raw) || Number(raw) > 10_000_000) return c.json({error:'Offset inválido'},400)
  return c.json(await listChats(c.get('user'),Number(raw)))
})
chatRoutes.get('/context',async c => {
  const contextKey=c.req.query('key')
  if (!contextKey || contextKey.length > 500) return c.json({error:'Contexto inválido'},400)
  return c.json(await getChatByContext(c.get('user'),contextKey))
})
chatRoutes.get('/:id',async c => {
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(c.req.param('id'))) return c.json({error:'Conversación inválida'},400)
  const chat=await getChat(c.get('user'),c.req.param('id'))
  return chat ? c.json(chat) : c.json({error:'Conversación no encontrada'},404)
})
