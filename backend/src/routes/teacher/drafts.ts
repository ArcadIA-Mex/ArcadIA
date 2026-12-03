import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import type { AppEnv } from '../../middleware/auth'
import { writeRateLimit } from '../../middleware/rateLimit'
import { DraftError, createDraft, discardDraft, getDraft, listDrafts, updateDraft } from '../../services/assessmentDrafts'
import { DRAFT_LIMITS, type AssessmentDraft, type DraftListResponse } from '@shared/assessments/draftContract'

/** Assessment drafts the creation wizards save and open. Publishing goes through the assignment and quiz routes. */
export const draftsRoutes = new Hono<AppEnv>()

const draftBodyLimit = bodyLimit({
  maxSize: DRAFT_LIMITS.bytes + 16_000,
  onError: c => c.json({ error: 'Borrador demasiado grande', errorCode: 'draft_too_large' }, 413),
})

function failure(c: Context<AppEnv>, error: unknown) {
  if (!(error instanceof DraftError)) throw error
  return c.json({ error: error.message, errorCode: error.code, ...(error.draft ? { draft: error.draft } : {}) }, error.status)
}

draftsRoutes.post('/drafts', draftBodyLimit, async c => {
  const body = await c.req.json().catch(() => null)
  try {
    const draft = await createDraft(c.get('user'), { classId: body?.classId, kind: body?.kind, content: body?.content, origin: 'wizard' })
    return c.json<AssessmentDraft>(draft, 201)
  } catch (error) { return failure(c, error) }
})

draftsRoutes.get('/drafts', async c => {
  const drafts = await listDrafts(c.get('user'), { status: c.req.query('status'), kind: c.req.query('kind'), classId: c.req.query('classId') })
  return c.json<DraftListResponse>({ drafts })
})

draftsRoutes.get('/drafts/:id', async c => {
  const draft = await getDraft(c.get('user'), c.req.param('id'))
  return draft ? c.json<AssessmentDraft>(draft) : c.json({ error: 'Borrador no encontrado', errorCode: 'draft_not_found' }, 404)
})

draftsRoutes.put('/drafts/:id', draftBodyLimit, async c => {
  const body = await c.req.json().catch(() => null)
  try {
    return c.json<AssessmentDraft>(await updateDraft(c.get('user'), c.req.param('id'), { revision: body?.revision, content: body?.content, classId: body?.classId }))
  } catch (error) { return failure(c, error) }
})

draftsRoutes.post('/drafts/:id/hide', writeRateLimit(), async c => {
  try {
    await discardDraft(c.get('user'), c.req.param('id'))
    return c.json({ id: c.req.param('id'), hidden: true })
  } catch (error) { return failure(c, error) }
})
