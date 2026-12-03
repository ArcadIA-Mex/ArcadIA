import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import type { AppEnv } from '../middleware/auth'
import { aiRateLimit, writeRateLimit } from '../middleware/rateLimit'
import { GenerationError } from '../services/generationError'
import { countTodayPrompts, getStudentLimits, refundPrompt, reservePrompt } from '../services/studentQuota'
import { generateStudyItem, prepareStudyRequest, studyPromptLog } from '../services/studyItems'
import {
  StudyItemError, getStudyItem, hideStudyItem, listStudyItems, recordStudyAttempt, studyNotFound, updateStudyItem,
} from '../services/studyItemStore'
import { STUDY_LIMITS, type StudyCreateResponse, type StudyItem, type StudyListResponse } from '@shared/study/studyContract'
import { log } from '../utils/logger'

/**
 * Mi estudio: a student's private practice quizzes, flashcards and study plans. Mounted
 * under the student routes, so only students reach it; a teacher gets 403 there. Every
 * query is scoped to the student, so another student's item is 404.
 */
export const studyRoutes = new Hono<AppEnv>()

const studyBodyLimit = bodyLimit({
  maxSize: STUDY_LIMITS.bytes + 16_000,
  onError: c => c.json({ error: 'El material de estudio es demasiado grande', errorCode: 'study_too_large' }, 413),
})

function failure(c: Context<AppEnv>, error: unknown) {
  if (error instanceof GenerationError) return c.json(error.body, error.status)
  if (!(error instanceof StudyItemError)) throw error
  return c.json({ error: error.message, errorCode: error.code, ...(error.item ? { item: error.item } : {}) }, error.status)
}

/**
 * Generates an item. It costs one prompt of the student's daily quota, reserved before the
 * model runs and given back when generation fails, the same as the chat agents.
 */
studyRoutes.post('/study', aiRateLimit(), bodyLimit({ maxSize: 8_000 }), async c => {
  const user = c.get('user')
  const body = await c.req.json().catch(() => null)
  let request
  try {
    request = await prepareStudyRequest(user, {
      kind: body?.kind, subject: body?.subject, sectionId: body?.sectionId, topic: body?.topic, language: body?.language,
    })
  } catch (error) { return failure(c, error) }

  const limits = await getStudentLimits(user)
  if (!limits.isEnabled) return c.json({ error: 'El uso de IA está deshabilitado por tu maestro en este momento' }, 403)
  // Study tools log as `planifica`, the closest existing agent, so Monitor's filters and labels keep working.
  const reservation = await reservePrompt(user, limits, { agent: 'planifica', subject: request.subject, prompt: studyPromptLog(request) })
  if (!reservation.ok) return c.json(reservation.body, reservation.status)

  try {
    const item = await generateStudyItem(user, request)
    return c.json<StudyCreateResponse>({ item, promptsUsedToday: await countTodayPrompts(user.sub), dailyLimit: limits.dailyLimit }, 201)
  } catch (error) {
    await refundPrompt(reservation.id)
    if (error instanceof GenerationError || error instanceof StudyItemError) return failure(c, error)
    // User and school are on the access line.
    log.error('student.study_failed', { kind: request.kind, error })
    return c.json({ error: 'No se pudo crear el material. Intenta de nuevo.', errorCode: 'study_generation_failed' }, 500)
  }
})

studyRoutes.get('/study', async c => {
  const items = await listStudyItems(c.get('user'), { subject: c.req.query('subject') })
  return c.json<StudyListResponse>({ items })
})

studyRoutes.get('/study/:id', async c => {
  const item = await getStudyItem(c.get('user'), c.req.param('id'))
  return item ? c.json<StudyItem>(item) : failure(c, studyNotFound())
})

studyRoutes.put('/study/:id', studyBodyLimit, async c => {
  const body = await c.req.json().catch(() => null)
  try {
    return c.json<StudyItem>(await updateStudyItem(c.get('user'), c.req.param('id'), { revision: body?.revision, content: body?.content, title: body?.title }))
  } catch (error) { return failure(c, error) }
})

studyRoutes.post('/study/:id/attempt', bodyLimit({ maxSize: 16_000 }), async c => {
  const body = await c.req.json().catch(() => null)
  try {
    return c.json<StudyItem>(await recordStudyAttempt(c.get('user'), c.req.param('id'), body))
  } catch (error) { return failure(c, error) }
})

studyRoutes.post('/study/:id/hide', writeRateLimit(), async c => {
  try {
    await hideStudyItem(c.get('user'), c.req.param('id'))
    return c.json({ id: c.req.param('id'), hidden: true })
  } catch (error) { return failure(c, error) }
})
