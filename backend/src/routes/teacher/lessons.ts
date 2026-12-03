import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import type { AppEnv } from '../../middleware/auth'
import { aiRateLimit, writeRateLimit } from '../../middleware/rateLimit'
import { GenerationError } from '../../services/generationError'
import { generateLessonPlan } from '../../services/lessonPlanGeneration'
import { LessonPlanError, getLessonPlan, hideLessonPlan, listLessonPlans, updateLessonPlan } from '../../services/lessonPlans'
import { LESSON_LIMITS, type LessonPlan, type LessonPlanListResponse } from '@shared/lessons/lessonPlanContract'

/** Teacher lesson plans: generate from the textbook, then list, edit and delete. */
export const lessonsRoutes = new Hono<AppEnv>()

const lessonBodyLimit = bodyLimit({
  maxSize: LESSON_LIMITS.bytes + 16_000,
  onError: c => c.json({ error: 'Plan de clase demasiado grande', errorCode: 'lesson_too_large' }, 413),
})

function failure(c: Context<AppEnv>, error: unknown) {
  if (error instanceof GenerationError) return c.json(error.body, error.status)
  if (!(error instanceof LessonPlanError)) throw error
  return c.json({ error: error.message, errorCode: error.code, ...(error.lesson ? { lesson: error.lesson } : {}) }, error.status)
}

lessonsRoutes.post('/lessons', aiRateLimit(), bodyLimit({ maxSize: 8_000 }), async c => {
  const body = await c.req.json().catch(() => null)
  try {
    const lesson = await generateLessonPlan(c.get('user'), {
      classId: body?.classId, unitId: body?.unitId, topic: body?.topic, minutes: body?.minutes,
      lessonDate: body?.lessonDate, language: body?.language,
    })
    return c.json<LessonPlan>(lesson, 201)
  } catch (error) { return failure(c, error) }
})

lessonsRoutes.get('/lessons', async c => {
  const lessons = await listLessonPlans(c.get('user'), { classId: c.req.query('classId') })
  return c.json<LessonPlanListResponse>({ lessons })
})

lessonsRoutes.get('/lessons/:id', async c => {
  const lesson = await getLessonPlan(c.get('user'), c.req.param('id'))
  return lesson ? c.json<LessonPlan>(lesson) : c.json({ error: 'Plan de clase no encontrado', errorCode: 'lesson_not_found' }, 404)
})

lessonsRoutes.put('/lessons/:id', lessonBodyLimit, async c => {
  const body = await c.req.json().catch(() => null)
  try {
    return c.json<LessonPlan>(await updateLessonPlan(c.get('user'), c.req.param('id'), {
      revision: body?.revision, content: body?.content, minutes: body?.minutes, title: body?.title, lessonDate: body?.lessonDate,
    }))
  } catch (error) { return failure(c, error) }
})

lessonsRoutes.post('/lessons/:id/hide', writeRateLimit(), async c => {
  try {
    await hideLessonPlan(c.get('user'), c.req.param('id'))
    return c.json({ id: c.req.param('id'), hidden: true })
  } catch (error) { return failure(c, error) }
})
