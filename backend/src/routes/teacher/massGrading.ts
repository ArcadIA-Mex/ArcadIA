import { gradingState } from '@shared/grading/gradingState'
import type { GradeStatusResponse, MassGradingProgress, QueuedResponse } from '@shared/grading/api'
import { MAX_MASS_GRADING_PAPERS } from '@shared/grading/api'
import { regradableSql, retryableSql } from '../../services/gradingEligibility'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import type { AppEnv } from '../../middleware/auth'
import { aiRateLimit, uploadRateLimit, writeRateLimit } from '../../middleware/rateLimit'
import { hideRecord } from '../../services/hiddenRecords'
import { db, lockPublication } from '../../db/runtime'
import { atomicRoute } from '../../db/atomicRoute'
import { newId } from '../../utils/id'
import { validateAssignmentFile } from '../../services/assignmentFiles'
import { undoPaperMatch, attachPaper, massRoster, PaperMatchConflict } from '../../services/massGrading'
import { log } from '../../utils/logger'

export const massGradingRoutes = new Hono<AppEnv>()
massGradingRoutes.post('/mass-grading/:assignmentId/files', uploadRateLimit(), bodyLimit({ maxSize:15*1024*1024 }), atomicRoute(async c => {
  const teacher = c.get('user').sub
  await lockPublication(`mass:${teacher}`)
  const a = await db.query('SELECT * FROM published_assignments WHERE id = ? AND teacher_id = ?').get(c.req.param('assignmentId'), teacher)
  if (!a || a.assignment_type !== 'upload' || !a.rubric) return c.json({error:'Mass grading request failed', errorCode:'mass_grading_request_failed'},400)
  const body = await c.req.json().catch(() => null)
  const file = validateAssignmentFile(body?.file)
  if (!file || !['application/pdf','image/png','image/jpeg'].includes(file.mime_type)) return c.json({error:'Mass grading request failed', errorCode:'mass_grading_request_failed'},400)
  let session = await db.query('SELECT id FROM bulk_grading_sessions WHERE assignment_id = ? AND teacher_id = ?').get(a.id,teacher)
  if (!session) {
    session = {id:newId()}
    await db.run('INSERT INTO bulk_grading_sessions (id, teacher_id, assignment_id, title, rubric, max_score) VALUES (?, ?, ?, ?, ?, ?)',[session.id,teacher,a.id,a.title,a.rubric,a.max_score])
  }
  // Client-generated IDs make retries idempotent even if the first response is lost.
  if (typeof body.id !== 'string' || !/^[a-zA-Z0-9-]{16,80}$/.test(body.id)) return c.json({error:'Mass grading request failed', errorCode:'mass_grading_request_failed'},400)
  const existing = await db.query('SELECT id, session_id FROM bulk_grading_documents WHERE id = ?').get(body.id)
  if (existing) return existing.session_id === session.id ? c.json({id:existing.id}) : c.json({error:'Mass grading request failed', errorCode:'mass_grading_request_failed'},409)
  const count = await db.query('SELECT COUNT(*) AS n FROM bulk_grading_documents WHERE session_id = ?').get(session.id)
  if (Number(count.n) >= MAX_MASS_GRADING_PAPERS) return c.json({error:'Mass grading request failed', errorCode:'mass_grading_request_failed'},400)
  await db.run('INSERT INTO bulk_grading_documents (id, session_id, filename, content_text) VALUES (?, ?, ?, ?)',[body.id,session.id,file.filename,JSON.stringify({file})])
  return c.json({id:body.id},201)
}))
massGradingRoutes.get('/mass-grading/:assignmentId', async c => {
  const a = await db.query('SELECT * FROM published_assignments WHERE id = ? AND teacher_id = ?').get(c.req.param('assignmentId'),c.get('user').sub)
  if (!a) return c.json({error:'Mass grading request failed', errorCode:'mass_grading_request_failed'},404)
  const documents = await db.query(`SELECT d.id, d.filename, d.status, d.error_message, d.student_name, u.nombre || ' ' || u.apellido AS assigned_name FROM bulk_grading_documents d JOIN bulk_grading_sessions b ON b.id = d.session_id LEFT JOIN users u ON u.id = d.student_name WHERE b.assignment_id = ? AND b.teacher_id = ? ORDER BY d.created_at`).all(a.id,c.get('user').sub)
  const submissions = await db.query('SELECT student_id FROM assignment_submissions WHERE assignment_id = ?').all(a.id)
  const assignedStudents = new Set(submissions.map(row => row.student_id))
  return c.json<MassGradingProgress>({canUpload:a.assignment_type === 'upload' && !!a.rubric?.trim(), documents, unassigned:(await massRoster(a)).filter(student => !assignedStudents.has(student.id))})
})
massGradingRoutes.get('/mass-grading/papers/:id/file', async c => {
  const row = await db.query('SELECT d.content_text FROM bulk_grading_documents d JOIN bulk_grading_sessions b ON b.id = d.session_id WHERE d.id = ? AND b.teacher_id = ?').get(c.req.param('id'),c.get('user').sub)
  if (!row) return c.json({error:'Mass grading request failed', errorCode:'mass_grading_request_failed'},404)
  c.header('Cache-Control','no-store')
  return c.json(JSON.parse(row.content_text).file)
})
massGradingRoutes.post('/mass-grading/papers/:id/match', async c => {
  const body = await c.req.json().catch(()=>null)
  if (typeof body?.studentId !== 'string') return c.json({error:'Mass grading request failed', errorCode:'mass_grading_request_failed'},400)
  try {
    await attachPaper(c.req.param('id'), body.studentId, c.get('user').sub)
    return c.json({ok:true})
  } catch (error) {
    if (error instanceof PaperMatchConflict) {
      return c.json({error:'Could not match paper', errorCode:'mass_grading_match_failed'},409)
    }
    throw error
  }
})

massGradingRoutes.post('/mass-grading/:assignmentId/retry', aiRateLimit(), atomicRoute(async c => {
  const teacherId = c.get('user').sub
  await lockPublication(`mass:${teacherId}`)
  const assignment = await db.query('SELECT id FROM published_assignments WHERE id = ? AND teacher_id = ?').get(c.req.param('assignmentId'), teacherId)
  if (!assignment) return c.json({error:'Assignment not found',errorCode:'mass_grading_request_failed'},404)
  const rows = await db.query(`UPDATE bulk_grading_documents SET status = 'pending', error_message = NULL, graded_at = NULL
    WHERE status = 'error' AND student_name IS NULL AND session_id IN
      (SELECT id FROM bulk_grading_sessions WHERE assignment_id = ? AND teacher_id = ?) RETURNING id`).all(assignment.id, teacherId)
  return c.json<QueuedResponse>({ queued: rows.length })
}))

// Temporary recovery control. Never reset a live claim or a published grade.
massGradingRoutes.post('/mass-grading/:assignmentId/retry-grading', aiRateLimit(), atomicRoute(async c => {
  const teacherId = c.get('user').sub
  const body = await c.req.json().catch(() => null)
  if (!body || (body.submissionId !== undefined && typeof body.submissionId !== 'string')) return c.json({error:'Invalid request',errorCode:'mass_grading_request_failed'},400)
  await lockPublication(`mass:${teacherId}`)
  const assignment = await db.query("SELECT id FROM published_assignments WHERE id = ? AND teacher_id = ? AND assignment_type = 'upload'").get(c.req.param('assignmentId'),teacherId)
  if (!assignment) return c.json({error:'Assignment not found',errorCode:'mass_grading_request_failed'},404)
  const rows = await db.query(`UPDATE assignment_submissions SET grading_attempts = 0,
    grading_error = NULL, grading_started_at = NULL
    WHERE assignment_id = ? AND ${retryableSql()}
      AND id = COALESCE(?, id) RETURNING id`).all(assignment.id, body.submissionId ?? null)
  log.info('grading.retry_queued', {assignmentId:assignment.id, requestedSubmissionId:body.submissionId ?? null, count:rows.length, queuedSubmissionIds:rows.map(row => row.id)})
  return c.json<QueuedResponse>({queued:rows.length})
}))

massGradingRoutes.post('/mass-grading/:assignmentId/papers/:submissionId/regrade', aiRateLimit(), bodyLimit({ maxSize: 16 * 1024 }), async c => {
  const body = await c.req.json().catch(() => null)
  if (!body || (body.guidance !== undefined && (typeof body.guidance !== 'string' || body.guidance.length > 2000))) {
    return c.json({errorCode:'grade_invalid_guidance'},400)
  }
  const guidance = body.guidance?.trim() || null
  const row = await db.query(`UPDATE assignment_submissions SET status = 'pending', grading_attempts = 0,
    grading_started_at = NULL, grading_error = NULL, regrade_guidance = ?
    WHERE id = ? AND ${regradableSql()}
    AND assignment_id IN (SELECT id FROM published_assignments WHERE id = ? AND teacher_id = ?)
    RETURNING id`).get(guidance, c.req.param('submissionId'), c.req.param('assignmentId'), c.get('user').sub)
  return row ? c.json<QueuedResponse>({queued:1}) : c.json({error:'Draft unavailable',errorCode:'grade_draft_unavailable'},409)
})


massGradingRoutes.post('/mass-grading/papers/:id/unmatch', async c => {
  try {
    await undoPaperMatch(c.req.param('id'), c.get('user').sub)
    return c.json({ok:true})
  } catch (error) {
    if (error instanceof PaperMatchConflict) return c.json({error:'Paper cannot be unassigned',errorCode:'mass_grading_match_failed'},409)
    throw error
  }
})


massGradingRoutes.get('/mass-grading/:assignmentId/grade-status', async c => {
  const a = await db.query('SELECT id, assignment_type, rubric, rubric_version FROM published_assignments WHERE id = ? AND teacher_id = ?').get(c.req.param('assignmentId'),c.get('user').sub)
  if (!a) return c.json({error:'Assignment not found',errorCode:'mass_grading_request_failed'},404)
  if (a.assignment_type !== 'upload' || !a.rubric?.trim()) return c.json<GradeStatusResponse>({submissions:[],matchingActive:false})
  const submissions = await db.query(`SELECT s.id, s.status, s.released, s.grading_error, s.grading_attempts, s.grading_token, s.grading_method, s.score, s.ai_score, s.draft_version, f.filename,
    CASE WHEN s.grading_token IS NULL THEN 0 ELSE 1 END AS active,
    CASE WHEN s.ai_score IS NULL THEN 0 ELSE 1 END AS has_draft, s.graded_at
    FROM assignment_submissions s JOIN assignment_files f ON f.submission_id = s.id
    WHERE s.assignment_id = ? ORDER BY s.id`).all(a.id)
  const matching = await db.query(`SELECT d.id FROM bulk_grading_documents d JOIN bulk_grading_sessions b ON b.id = d.session_id
    WHERE b.assignment_id = ? AND d.status IN ('pending','grading') LIMIT 1`).get(a.id)
  return c.json<GradeStatusResponse>({submissions:submissions.map(s => ({id:s.id,status:s.status,released:s.released,graded_at:s.graded_at,active:s.active,...gradingState(a,s)})),matchingActive:!!matching})
})

// Unmatched papers can be removed ("Remove paper") without touching student-owned submissions.
// They are hidden: kept 30 days in hidden_records, and gone from the batch and its upload cap.
massGradingRoutes.post('/mass-grading/papers/:id/hide', writeRateLimit(), atomicRoute(async c => {
  const user = c.get('user')
  const paperId = c.req.param('id') ?? ''
  const hidden = await hideRecord({
    entity: 'mass_grading_paper', recordId: paperId, schoolId: user.schoolId, hiddenBy: user.sub,
    item: { table: 'bulk_grading_documents', where: `id = ? AND status IN ('pending','error')
      AND session_id IN (SELECT id FROM bulk_grading_sessions WHERE teacher_id = ?)
      AND NOT EXISTS (SELECT 1 FROM assignment_files WHERE bulk_document_id = bulk_grading_documents.id)`, params: [paperId, user.sub] },
  })
  return hidden ? c.json({id:paperId,hidden:true}) : c.json({errorCode:'mass_grading_match_failed'},409)
}))
