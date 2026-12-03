import { restoreChat, saveChat, ChatRequestError } from '../../services/chatHistory'
import { runExplica } from '../../services/agents/explica'
import { runResumia } from '../../services/agents/resumia'
import { runDestaca } from '../../services/agents/destaca'
import { runPlanifica } from '../../services/agents/planifica'
import { runBusca } from '../../services/agents/busca'
import { Hono } from 'hono'
import { db } from '../../db/runtime'
import type { AppEnv } from '../../middleware/auth'
import { aiRateLimit } from '../../middleware/rateLimit'
import { withConversationContext } from '../../utils/conversation'
import { log } from '../../utils/logger'

/** The teacher learning assistant: the student agents without student scope checks or quotas. */
export const agentRoutes = new Hono<AppEnv>()

agentRoutes.post('/agent', aiRateLimit(), async (c) => {
  const user = c.get('user')
  const body = await c.req.json().catch(() => null)
  const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : ''
  const conversation = body?.conversation ?? []
  if (!prompt || prompt.length > 6000 || !Array.isArray(conversation) || conversation.length > 6 || conversation.some((m:any)=>!['user','assistant'].includes(m?.role) || typeof m?.text !== 'string' || m.text.length > 6000) || !['explica','resumia','destaca','planifica','busca'].includes(body?.agent)) return c.json({error:'Solicitud inválida'},400)
  try { await restoreChat(body,user) } catch (error) {
    if (error instanceof ChatRequestError) return c.json({error:error.message},error.status)
    throw error
  }
  if (!body.classId || typeof body.classId !== 'string') return c.json({error:'Selecciona una clase'},400)
  let subject: string | undefined
  let grade = Number(user.grade) || 7
  let groupName = user.groupName ?? undefined
  if (body.classId) {
    const cls = await db.query('SELECT id,subject,grade,group_name FROM classes WHERE id = ? AND teacher_id = ? AND school_id = ? AND is_active = 1').get(body.classId,user.sub,user.schoolId)
    if (!cls) return c.json({error:'Clase no encontrada'},404)
    subject = cls.subject; grade = cls.grade; groupName = cls.group_name
  }
  try {
    const contextualPrompt = withConversationContext(prompt, body.conversation ?? [])
    const options = {prompt:contextualPrompt,grade,subject,topic:typeof body.topic === 'string' ? body.topic.slice(0,300) : undefined}
    let result: any
    switch(body.agent) {
      case 'explica': result = await runExplica(options); break
      case 'resumia': result = await runResumia(options); break
      case 'destaca': result = await runDestaca({...options,subject:subject ?? '',studentId:user.sub,schoolId:user.schoolId,groupName}); break
      case 'planifica': result = await runPlanifica(options); break
      case 'busca': result = await runBusca(options); break
    }
    const chat = await saveChat({...body,prompt,subject},user,result)
    return c.json({...result,chat,promptsUsedToday:0,dailyLimit:0})
  } catch (error) {
    log.error('teacher.agent_failed', { agent: body.agent, promptChars: prompt.length, error })
    return c.json({error:'No se pudo procesar la solicitud. Intenta de nuevo.'},500)
  }
})
