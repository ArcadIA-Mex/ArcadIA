import { Hono } from 'hono'
import { authMiddleware, requireRole, type AppEnv } from '../middleware/auth'
import { listChats } from '../services/chatHistory'

export const chatRoutes = new Hono<AppEnv>()
chatRoutes.use('*',authMiddleware)
chatRoutes.use('*',requireRole('estudiante','docente'))
chatRoutes.get('/',async c => c.json(await listChats(c.get('user'))))
