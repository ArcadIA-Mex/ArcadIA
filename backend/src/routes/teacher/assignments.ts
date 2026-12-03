import { gradingState } from '@shared/grading/gradingState'
import { readyDraftSql, releasableSql } from '../../services/gradingEligibility'
import { MAX_PLAN_BYTES, interpretRubric, validateRubricPlan } from '../../services/rubricPipeline'
import { bodyLimit } from 'hono/body-limit'
import { downloadAssignmentFile, validateAssignmentFile } from '../../services/assignmentFiles'
import { atomicRoute } from '../../db/atomicRoute'
import { Hono } from 'hono'
import { csvCell } from '../../utils/csv'
import { db, lockPublication } from '../../db/runtime'
import type { AppEnv } from '../../middleware/auth'
import { aiRateLimit, uploadRateLimit, writeRateLimit } from '../../middleware/rateLimit'
import { hideRecord } from '../../services/hiddenRecords'
import { newId } from '../../utils/id'
import { errorName, log } from '../../utils/logger'
import { parseStoredJson } from '../../utils/storedJson'
import { callAI } from '../../services/openai'
import { renumberPublishedAssignments } from '../../services/publishedAssignments'
import { validateTypedQuestion } from '@shared/assessments/questionTypes'
import { defaultAssignmentType, gradeSubmissionWithAI, parseQuestions, type AssignmentType } from '../../services/assignmentGrading'
import { extractTextFromDocument } from '../../services/documentParser'
import { generateAssignment } from '../../services/assignmentGeneration'
import { fileOwnerOf, parseFileIds } from '../../services/fileGrounding'
import { markDraftPublished } from '../../services/assessmentDrafts'
import { GenerationError } from '../../services/generationError'
import { getTeacherClass } from './shared'

/** Assignments: generation, publishing, submissions, AI grading, release and CSV export. */
export const assignmentsRoutes = new Hono<AppEnv>()

assignmentsRoutes.post('/assignments/rubric/interpret', aiRateLimit(), bodyLimit({ maxSize: 100000, onError:c => c.json({errorCode:'rubric_too_large'},413) }), async c => {
  const body = await c.req.json().catch(error => { if (error instanceof SyntaxError) return null; throw error })
  if (typeof body?.source !== 'string' || !body.source.trim() || body.source.length > 30000
    || typeof body.maxScore !== 'number' || !Number.isFinite(body.maxScore) || body.maxScore <= 0 || body.maxScore > 100) {
    return c.json({ error: 'Invalid rubric', errorCode: 'rubric_plan_invalid' }, 400)
  }
  try { return c.json(await interpretRubric(body.source.trim(), body.maxScore)) }
  catch (error) {
    const cause = error instanceof Error && error.cause instanceof Error ? error.cause.message : undefined
    // Validator and provider messages only; the rubric text never goes in the log.
    log.warn('rubric.interpret_failed', { detail: error instanceof Error ? error.message : errorName(error), causeDetail: cause })
    return c.json({ error: 'Could not interpret rubric', errorCode: 'rubric_interpretation_failed' }, 422)
  }
})

function validRubricInstructions(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 10000) return false
  const words = value.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
  return /\p{L}/u.test(value) && new Set(words).size >= 2
}

// "Use the language of the instructions" alone came back in English for Spanish instructions,
// so the teacher's language is named outright. Spanish is the default, like the rest of the app.
const rubricLanguage = (value: unknown) => value === 'en' ? 'English' : 'Spanish'

async function generateRubricSource(instructions:string, maxScore:number, language = 'Spanish') {
  const result = await callAI({
    systemPrompt:`Draft a concise grading rubric for the teacher based on the assignment instructions. Write the whole rubric in ${language}. Give each criterion a point maximum and concrete expectations. The points must add up to maxScore. Return only the rubric as plain text, with no Markdown.`,
    userMessage:JSON.stringify({instructions:instructions.trim(),maxScore}), temperature:0, maxTokens:2000,
  })
  return result.text.trim()
}

assignmentsRoutes.post('/assignments/rubric/generate', aiRateLimit(), bodyLimit({maxSize:64_000,onError:c => c.json({errorCode:'rubric_too_large'},413)}), async c => {
  const body = await c.req.json().catch(error => { if (error instanceof SyntaxError) return null; throw error })
  if (!validRubricInstructions(body?.instructions) ||
      typeof body.maxScore !== 'number' || !Number.isFinite(body.maxScore) || body.maxScore < 1 || body.maxScore > 100) return c.json({errorCode:'rubric_generation_invalid'},400)
  let source: string
  try { source = await generateRubricSource(body.instructions, body.maxScore, rubricLanguage(body.language)) }
  catch { return c.json({errorCode:'rubric_interpretation_failed'},502) }
  if (!source || source.length > 30000) return c.json({error:'Could not generate rubric',errorCode:'rubric_interpretation_failed'},422)
  return c.json({source})
})

assignmentsRoutes.put('/assignments/:id/rubric-plan', bodyLimit({maxSize:MAX_PLAN_BYTES, onError:c => c.json({errorCode:'rubric_too_large'},413)}), atomicRoute(async c => {
  const assignment = await db.query('SELECT rubric_plan, rubric, max_score FROM published_assignments WHERE id = ? AND teacher_id = ?').get(c.req.param('id'), c.get('user').sub)
  if (!assignment) return c.json({ error: 'Assignment not found' }, 404)
  const body = await c.req.json().catch(error => {
    if (error instanceof SyntaxError) return null
    throw error
  })
  let plan
  try {
    if (typeof body?.source !== 'string' || !body.source.trim() || body.source.length > 30000) throw new Error('Invalid rubric')
    plan = validateRubricPlan(body, body.source.trim(), Number(assignment.max_score))
  } catch { return c.json({ error: 'Invalid rubric', errorCode: 'rubric_plan_invalid' }, 400) }
  const serialized = JSON.stringify(plan)
  if (serialized === assignment.rubric_plan) return c.json({ok:true})
  await db.run('UPDATE published_assignments SET rubric_plan = ?, rubric = ?, rubric_version = rubric_version + 1 WHERE id = ?', [serialized, plan.source, c.req.param('id')])
  await db.run(`UPDATE assignment_submissions SET grading_token = NULL, grading_started_at = NULL, grading_attempts = 0,
      ai_score = NULL, ai_feedback = NULL, grading_audit = NULL, question_breakdown = NULL, status = 'pending',
      grading_error = 'grade_rubric_changed'
      WHERE assignment_id = ? AND released = 0 AND (grading_method = 'ai' OR status = 'pending')`, [c.req.param('id')])
  return c.json({ ok: true })

}))


/**
 * Generate an assignment grounded in the class's textbook.
 *
 * This used to be a bare `callAI` on the teacher's free-text prompt: no
 * retrieval, no subject filter, no book context of any kind. Whatever the model
 * associated with "assignment, grade 8, Matemáticas" came back — which is why a
 * teacher asking for homework got generic primary-school arithmetic that had
 * nothing to do with the unit they were teaching.
 *
 * Now the class fixes grade + subject, an optional curriculum unit fixes the
 * topic, and every question must cite the source it came from. When the book
 * has nothing for the requested unit we fail with an explicit error instead of
 * falling back to the model's own knowledge — that fallback IS the bug.
 */
// Parse a teacher-owned rubric into editable text before assignment creation.
assignmentsRoutes.post('/assignments/rubric', uploadRateLimit(), aiRateLimit(), bodyLimit({ maxSize: 15 * 1024 * 1024, onError:c => c.json({errorCode:'rubric_too_large'},413) }), async c => {
  const body = await c.req.json().catch(error => { if (error instanceof SyntaxError) return null; throw error })
  const file = validateAssignmentFile(body?.file)
  if (!file) return c.json({ errorCode: 'rubric_file_invalid' }, 400)
  const parsed = await extractTextFromDocument(file.file_data, file.mime_type, file.filename)
  if (!parsed.success || !parsed.text.trim()) return c.json({ errorCode: 'rubric_unreadable' }, 422)
  if (parsed.text.length > 30000) return c.json({ errorCode: 'rubric_too_large' }, 400)
  return c.json({ filename: file.filename, text: parsed.text, lowConfidence: !!parsed.lowConfidence })
})

assignmentsRoutes.post('/assignments/generate', aiRateLimit(), async (c) => {
  const user = c.get('user')
  const body = await c.req.json().catch(() => null)
  if (!body?.prompt) {
    return c.json({ error: 'Se requiere un prompt descriptivo.' }, 400)
  }
  const prompt = String(body.prompt).trim()
  // Optional teacher files to ground on instead of the textbook.
  const fileIds = parseFileIds(body.fileIds)
  if (!fileIds) return c.json({ error: 'Lista de archivos no válida.', errorCode: 'file_ids_invalid' }, 400)

  // The class is the source of truth for grade and subject. `subject`/`grade`
  // in the body are accepted only as a legacy fallback while clients update.
  const classId = body.classId ? String(body.classId) : ''
  const cls = classId ? (await getTeacherClass(user, classId)) : null
  if (classId && !cls) return c.json({ error: 'Clase no encontrada' }, 404)

  const subject = cls?.subject ?? (body.subject ? String(body.subject).trim() : '')
  const grade = cls?.grade ?? (body.grade ? Number(body.grade) : null)

  if (!subject || !grade) {
    return c.json({
      error: 'Selecciona una clase para generar una tarea basada en el libro.',
      classRequired: true,
    }, 400)
  }

  try {
    return c.json(await generateAssignment({
      grade, subject, prompt, tocItemId: body.tocItemId, questionCount: body.questionCount, questionTypes: body.questionTypes,
      // Files are checked inside the service before any AI call: someone else's file is a 404.
      ...(fileIds.length ? { source: { kind: 'files' as const, owner: fileOwnerOf(user), fileIds } } : {}),
    }))
  } catch (error) {
    if (error instanceof GenerationError) return c.json(error.body, error.status)
    throw error
  }
})

// Create assignment (comprehension = free text, qa = structured questions)
assignmentsRoutes.post('/assignments', bodyLimit({maxSize:MAX_PLAN_BYTES + 128_000}), async c => {
  const user = c.get('user')
  const body = await c.req.json().catch(() => null)
  if (body?.assignmentType === 'upload' && !String(body.rubric ?? '').trim()) {
    if (!validRubricInstructions(body.instructions)) {
      return c.json({error:'Add instructions or set up a grading rubric first.'},400)
    }
    if (!await getTeacherClass(user, String(body.classId))) return c.json({error:'Clase no encontrada'},404)
    body.rubric = await generateRubricSource(body.instructions, Math.min(100,Math.max(1,Number(body.maxScore)||100)), rubricLanguage(body.language))
    if (!body.rubric) return c.json({error:'Could not generate rubric',errorCode:'rubric_interpretation_failed'},422)
  }
  return atomicRoute(async c => {
    await lockPublication(`publications:${user.sub}`)
    if (!body?.classId || typeof body?.instructions !== 'string' || (body.assignmentType !== 'upload' && !body.instructions.trim())) {
      return c.json({ error: 'Clase e instrucciones son requeridos' }, 400)
    }
    const cls = (await getTeacherClass(user, String(body.classId)))
    if (!cls) return c.json({ error: 'Clase no encontrada' }, 404)

    const assignmentType: AssignmentType =
      body.assignmentType === 'upload' ? 'upload'
      : body.assignmentType === 'qa' ? 'qa'
      : body.assignmentType === 'comprehension' ? 'comprehension'
      : defaultAssignmentType(cls.subject)

    let questionsJson: string | null = null
    if (assignmentType === 'qa') {
      // Keep `points`. The generator produces them and the grading prompt renders
      // "[N pts]" per question, but they used to be dropped here — so the grader
      // was told every question was worth the default regardless of difficulty.
      // `fuentes` rides along too. This mapping rebuilds each object from scratch,
      // so any field not named here is silently dropped — which is exactly how
      // `points` was lost before. Sources must survive publish or the teacher's
      // verification disappears the moment the assignment is saved.
      const questions = Array.isArray(body.questions)
        ? body.questions
            .map((q: unknown) => {
              const raw = q as any
              const points = Number(raw?.points)
              const fuentes = Array.isArray(raw?.fuentes)
                ? raw.fuentes
                    .map((f: any) => ({
                      chunkId: String(f?.chunkId ?? ''),
                      libro: String(f?.libro ?? ''),
                      materia: String(f?.materia ?? ''),
                      pagina: f?.pagina == null ? null : Number(f.pagina),
                    }))
                    .filter((f: { libro: string }) => f.libro)
                : []
              // The teacher may have hand-edited a generated question (e.g.
              // retyped an option without updating "answer"). Unlike at
              // generation time — where a malformed mcq is dropped because it
              // came from an untrusted model — here the question is something
              // the teacher reviewed and approved, so a broken mcq/true_false
              // shape downgrades to a plain open question instead of vanishing
              // from the assignment the teacher thought they were publishing.
              const typed = validateTypedQuestion(raw) ?? { type: 'open' as const }
              return {
                type: typed.type,
                text: String(raw?.text ?? raw ?? '').trim(),
                points: Number.isFinite(points) && points > 0 ? points : 5,
                ...(typed.options ? { options: typed.options } : {}),
                ...(typed.answer !== undefined ? { answer: typed.answer } : {}),
                ...(fuentes.length > 0 ? { fuentes } : {}),
              }
            })
            .filter((q: { text: string }) => q.text)
        : []
      if (questions.length === 0) {
        return c.json({ error: 'Agrega al menos una pregunta para tareas de preguntas y respuestas' }, 400)
      }
      questionsJson = JSON.stringify(questions)
    }

    const maxScore = Math.min(100, Math.max(1, Number(body.maxScore) || 100))
    // Persisted at creation so auto-grading on submit can honour it. Previously
    // it could only be set later, via the ai-grade endpoint.
    const rubric = body?.rubric ? String(body.rubric).trim() : null
    if (rubric && rubric.length > 30000) return c.json({ error: 'La rúbrica es demasiado larga' }, 400)
    let rubricPlan: string | null = null
    if (body.rubricPlan !== undefined && body.rubricPlan !== null) {
      try { rubricPlan = JSON.stringify(validateRubricPlan(body.rubricPlan, rubric ?? '', maxScore)) }
      catch { return c.json({ error: 'Invalid rubric', errorCode: 'rubric_plan_invalid' }, 400) }
    }
    const autoRelease = 0
    const sourcesJson = Array.isArray(body?.fuentes) && body.fuentes.length > 0
      ? JSON.stringify(body.fuentes)
      : null
    const unitId = body?.unitId ? String(body.unitId) : null

    await renumberPublishedAssignments(user.sub, cls.grade, cls.group_name, cls.subject)
    const numRow = (await db.query(`
      SELECT COALESCE(MAX(assignment_number), 0) as n FROM published_assignments
      WHERE teacher_id = ? AND grade = ? AND group_name = ? AND subject = ?
    `).get(user.sub, cls.grade, cls.group_name, cls.subject)) as { n: number }
    const assignmentNumber = (numRow?.n ?? 0) + 1
    const numberedTitle = assignmentType === 'qa'
      ? `Preguntas y respuestas ${assignmentNumber}`
      : `Text Analysis ${assignmentNumber}`
    // The teacher's own title is the title; renumbering only rewrites generated ones.
    const customTitle = body?.title ? String(body.title).trim().slice(0, 200) : ''
    const title = customTitle || numberedTitle
    const instructions = String(body.instructions).trim()

    const id = newId()
    await db.run(`
      INSERT INTO published_assignments (
        id, teacher_id, school_id, class_id, grade, group_name, subject,
        title, instructions, due_at, assignment_type, questions, max_score, assignment_number,
        rubric, auto_release, sources, unit_id, rubric_plan
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [id, user.sub, cls.school_id, cls.id, cls.grade, cls.group_name, cls.subject,
        assignmentType === 'upload' ? customTitle || `Tarea ${assignmentNumber}` : title, instructions,
        body.dueAt ?? null, assignmentType, questionsJson, maxScore, assignmentNumber,
        rubric, autoRelease, sourcesJson, unitId, rubricPlan])
    // Publishing from a draft marks it used in the same transaction; a second publish rolls back.
    if (body.draftId !== undefined && !(typeof body.draftId === 'string' && await markDraftPublished(user, body.draftId, 'assignment', id))) {
      return c.json({ error: 'El borrador ya se publicó o ya no existe.', errorCode: 'draft_published' }, 409)
    }
    return c.json({
      id, assignment_number: assignmentNumber,
      grade: cls.grade, group_name: cls.group_name, subject: cls.subject,
      assignment_type: assignmentType,
      auto_release: false,
    }, 201)
  })(c)
})

// "Delete" hides: the assignment and its submissions, files and mass-grading papers are kept
// 30 days in hidden_records and leave the live tables, so no read sees them.
assignmentsRoutes.post('/assignments/:id/hide', writeRateLimit(), atomicRoute(async (c) => {
  const user = c.get('user')
  await lockPublication(`publications:${user.sub}`)
  const assignmentId = c.req.param('id') ?? ''
  const row = (await db.query('SELECT id, school_id, grade, group_name, subject FROM published_assignments WHERE id = ? AND teacher_id = ?')
    .get(assignmentId, user.sub)) as { id: string; school_id: string; grade: number; group_name: string; subject: string } | null
  if (!row) return c.json({ error: 'Tarea no encontrada' }, 404)
  await hideRecord({
    entity: 'assignment', recordId: assignmentId, schoolId: row.school_id, hiddenBy: user.sub,
    item: { table: 'published_assignments', where: 'id = ?', params: [assignmentId] },
    // Restore order: each row's parent first.
    children: [
      { table: 'assignment_submissions', where: 'assignment_id = ?', params: [assignmentId] },
      { table: 'assignment_files', where: 'submission_id IN (SELECT id FROM assignment_submissions WHERE assignment_id = ?)', params: [assignmentId] },
      { table: 'bulk_grading_sessions', where: 'assignment_id = ?', params: [assignmentId] },
      { table: 'bulk_grading_documents', where: 'session_id IN (SELECT id FROM bulk_grading_sessions WHERE assignment_id = ?)', params: [assignmentId] },
    ],
  })
  await renumberPublishedAssignments(user.sub, row.grade, row.group_name, row.subject)
  return c.json({ id: assignmentId, hidden: true })
}))

assignmentsRoutes.get('/assignments', async (c) => {
  const user = c.get('user')
  const rows = (await db.query(`
    SELECT pa.id, pa.grade, pa.group_name, pa.subject, pa.title, pa.instructions, pa.due_at, pa.created_at,
           pa.assignment_type, pa.max_score, pa.assignment_number,
           (SELECT COUNT(*) FROM assignment_submissions s WHERE s.assignment_id = pa.id) as submission_count,
           (SELECT COUNT(*) FROM assignment_submissions s
             WHERE s.assignment_id = pa.id
               AND (s.status = 'pending' OR s.released = 0)) as pending_count
    FROM published_assignments pa WHERE pa.teacher_id = ?
    ORDER BY pa.created_at DESC
  `).all(user.sub)) as any[]
  return c.json(rows)
})

assignmentsRoutes.get('/submissions/:id/preview', c => downloadAssignmentFile(c, 'docente', true))

assignmentsRoutes.get('/assignments/:id/submissions', async (c) => {
  const user = c.get('user')
  const assignmentId = c.req.param('id')
  const assignment = (await db.query(`
    SELECT id, title, subject, grade, group_name, instructions, assignment_type, questions, max_score, rubric, rubric_plan, rubric_version, assignment_number, due_at
    FROM published_assignments
    WHERE id = ? AND teacher_id = ?
  `).get(assignmentId, user.sub)) as any
  if (!assignment) return c.json({ error: 'Tarea no encontrada' }, 404)

  const submissions = (await db.query(`
    SELECT s.id, s.content, s.score, s.feedback, s.status, s.submitted_at, s.graded_at,
           s.ai_score, s.ai_feedback, s.grading_method, s.released, s.extra_credit, s.grading_error, s.grading_attempts, s.grading_token, s.draft_version,
           s.grading_audit, s.question_breakdown,
           u.nombre, u.apellido, u.id as student_id, f.filename, f.mime_type, f.size_bytes
    FROM assignment_submissions s
    LEFT JOIN assignment_files f ON f.submission_id = s.id
    JOIN users u ON u.id = s.student_id
    WHERE s.assignment_id = ?
    ORDER BY s.submitted_at DESC
  `).all(assignmentId)) as any[]

  // Include every active student in the assignment's class so the teacher can
  // distinguish work that is missing from work that is waiting for review.
  const students = (await db.query(`
    SELECT id, nombre, apellido
    FROM users
    WHERE school_id = (SELECT school_id FROM published_assignments WHERE id = ?)
      AND grade = ? AND group_name = ? AND role = 'estudiante' AND is_active = 1
    ORDER BY apellido, nombre, id
  `).all(assignmentId, assignment.grade, assignment.group_name)) as any[]

  return c.json({
    assignment: {
      ...assignment,
      questions: parseQuestions(assignment.questions),
    },
    students,
    // The raw audit holds prompts and model output; send only the per-criterion results.
    submissions:submissions.map(({ grading_audit, question_breakdown, ...s }) => ({
      ...s,
      ...gradingState(assignment,s),
      criteria_scores: criteriaScores(grading_audit, assignment.rubric_plan),
      question_breakdown: questionBreakdown(question_breakdown),
    })),
  })
})

type CriterionScore = { id: string; label: string; maxPoints: number | null; score: number | null; explanation: string; evidence: string[] }

/** Per-criterion AI results from a rubric-plan grading audit, labelled from the plan it used. */
export function criteriaScores(audit: string | null, planJson: string | null): CriterionScore[] | null {
  try {
    const parsed = audit ? JSON.parse(audit) : null
    const rows = parsed?.response?.criteria
    if (!Array.isArray(rows) || !rows.length) return null
    const plan = parsed.plan ?? (planJson ? JSON.parse(planJson) : null)
    const criteria: Array<{ id: string; label: string; maxPoints: number | null }> = Array.isArray(plan?.criteria) ? plan.criteria : []
    return rows.flatMap((row: any) => {
      if (!row || typeof row !== 'object') return []
      const criterion = criteria.find(c => c.id === row.id)
      return [{
        id: String(row.id),
        label: criterion?.label ?? String(row.id),
        maxPoints: typeof criterion?.maxPoints === 'number' ? criterion.maxPoints : null,
        score: typeof row.score === 'number' && Number.isFinite(row.score) ? row.score : null,
        explanation: typeof row.explanation === 'string' ? row.explanation : '',
        evidence: Array.isArray(row.evidence) ? row.evidence.filter((e: unknown): e is string => typeof e === 'string').slice(0, 5) : [],
      }]
    })
  } catch { return null }
}

/** Per-question AI results for question-and-answer work. */
export function questionBreakdown(raw: string | null): Array<{ question: string; score: number; maxPoints: number; feedback: string }> | null {
  try {
    const rows = raw ? JSON.parse(raw) : null
    if (!Array.isArray(rows) || !rows.length) return null
    return rows.flatMap((row: any) => row && typeof row.score === 'number' && typeof row.maxPoints === 'number'
      ? [{ question: String(row.question ?? ''), score: row.score, maxPoints: row.maxPoints, feedback: typeof row.feedback === 'string' ? row.feedback : '' }] : [])
  } catch { return null }
}

// AI grade all pending submissions for an assignment
assignmentsRoutes.post('/assignments/:id/ai-grade', aiRateLimit(), async (c) => {
  const user = c.get('user')
  const assignmentId = c.req.param('id')

  const assignment = (await db.query(`
    SELECT id, title, subject, instructions, assignment_type, questions, max_score, rubric, rubric_plan, rubric_version
    FROM published_assignments WHERE id = ? AND teacher_id = ?
  `).get(assignmentId, user.sub)) as any
  if (!assignment) return c.json({ error: 'Tarea no encontrada' }, 404)

  const rubric = assignment.rubric?.trim()
  if (!rubric) return c.json({ error: 'Agrega una rúbrica al crear la tarea para calificar con IA.' }, 400)
  // Optional subset: grade only these submissions. Omitted means every unreleased submission.
  const payload = await c.req.json().catch(() => ({})) as { submissionIds?: unknown }
  const onlyIds = Array.isArray(payload?.submissionIds)
    ? new Set(payload.submissionIds.filter((id): id is string => typeof id === 'string').slice(0, 1000))
    : null
  const maxScore = assignment.max_score || 100
  await db.run('UPDATE published_assignments SET rubric = ?, max_score = ? WHERE id = ?', [rubric, maxScore, assignmentId])
  if (assignment.assignment_type === 'upload') {
    await db.run(`UPDATE assignment_submissions SET status = 'pending', grading_attempts = 0,
      grading_error = NULL, grading_started_at = NULL, grading_token = NULL
      WHERE assignment_id = ? AND released = 0`, [assignmentId])
    return c.json({ graded: 0, queued: true, results: [] })
  }

  const questions = parseQuestions(assignment.questions)
  // Anything the teacher has not yet released is fair game: never-graded rows
  // AND existing AI drafts. Restricting this to status='pending' made the
  // endpoint a permanent no-op once submissions were auto-drafted on submit —
  // the teacher was always told "0 entregas evaluadas". Re-running with a
  // revised rubric is the whole point of the button.
  const pending = (await db.query(`
    SELECT s.id, s.content, u.nombre, u.apellido
    FROM assignment_submissions s
    JOIN users u ON u.id = s.student_id
    WHERE s.assignment_id = ? AND s.released = 0
  `).all(assignmentId)) as any[]
  const toGrade = onlyIds ? pending.filter(sub => onlyIds.has(sub.id)) : pending

  const results: Array<{ submissionId: string; ai_score: number; ai_feedback: string }> = []
  const failures: Array<{ submissionId: string; error: string }> = []
  for (const sub of toGrade) {
    try {
      const graded = await gradeSubmissionWithAI({
        assignmentType: assignment.assignment_type,
        instructions: assignment.instructions,
        questions,
        rubric,
        rubricPlan: assignment.rubric_plan,
        maxScore,
        submissionContent: sub.content,
        subject: assignment.subject,
        studentName: 'Estudiante',
      })
      const breakdownJson = graded.questionBreakdown ? JSON.stringify(graded.questionBreakdown) : null
      const saved = await db.query(`
        UPDATE assignment_submissions
        SET ai_score = ?, ai_feedback = ?, grading_method = 'ai', status = 'graded',
            question_breakdown = ?, grading_audit = ?, graded_at = ${db.now}, draft_version = ?, grading_error = NULL, grading_attempts = grading_attempts + 1
        WHERE id = ? AND released = 0 AND (SELECT rubric_version FROM published_assignments WHERE id = assignment_submissions.assignment_id) = ? RETURNING id
      `).get(graded.score, graded.feedback, breakdownJson, graded.rubricAudit ?? null, assignment.rubric_version, sub.id, assignment.rubric_version)
      if (!saved) continue
      results.push({ submissionId: sub.id, ai_score: graded.score, ai_feedback: graded.feedback })
    } catch (err) {
      // One bad submission must not abort the batch.
      const message = err instanceof Error ? err.message : String(err)
      log.warn('grading.batch_item_failed', { assignmentId, submissionId: sub.id, errorClass: errorName(err) })
      const recorded = await db.query(
        `UPDATE assignment_submissions
         SET grading_error = ?, grading_attempts = grading_attempts + 1
         WHERE id = ? AND released = 0 AND (SELECT rubric_version FROM published_assignments WHERE id = assignment_submissions.assignment_id) = ? RETURNING id`).get(
        message, sub.id, assignment.rubric_version,
      )
      if (!recorded) continue
      failures.push({ submissionId: sub.id, error: message })
    }
  }

  return c.json({ graded: results.length, failed: failures.length, results, failures })
})

// Confirm AI draft (or manual) grade and release to student
assignmentsRoutes.post('/assignments/submissions/:id/confirm', async (c) => {
  const user = c.get('user')
  const submissionId = c.req.param('id')
  const body = await c.req.json().catch(() => null)

  const sub = (await db.query(`
    SELECT s.id, s.ai_score, s.ai_feedback, s.score, s.extra_credit, pa.max_score, pa.teacher_id
    FROM assignment_submissions s
    JOIN published_assignments pa ON pa.id = s.assignment_id
    WHERE s.id = ? AND pa.teacher_id = ?
  `).get(submissionId, user.sub)) as any
  if (!sub) return c.json({ error: 'Entrega no encontrada' }, 404)

  const maxScore = sub.max_score ?? 100
  const extraCredit = body?.extraCredit === undefined ? (sub.extra_credit ?? 0) : body.extraCredit
  if (typeof extraCredit !== 'number' || !Number.isFinite(extraCredit) || extraCredit < 0 || extraCredit > 100) return c.json({ error: 'Crédito extra inválido (0-100)' }, 400)
  let score = body?.score !== undefined ? body.score : (sub.score !== null ? sub.score - (sub.extra_credit ?? 0) : sub.ai_score)
  let feedback = body?.feedback !== undefined ? String(body.feedback) : (sub.ai_feedback ?? null)
  if (typeof score !== 'number' || !Number.isFinite(score) || score < 0 || score > maxScore) {
    return c.json({ error: `Calificación inválida (0-${maxScore})` }, 400)
  }
  score = Math.round((score + extraCredit) * 100) / 100
  feedback = feedback ? String(feedback).trim() : null

  const saved = await db.query(`
    UPDATE assignment_submissions
    SET score = ?, extra_credit = ?, feedback = ?, status = 'graded', graded_at = ${db.now}, released = 1, grading_token = NULL
    WHERE id = ?
      AND (? = 1 OR ${readyDraftSql()})
      AND (SELECT rubric_version FROM published_assignments WHERE id = assignment_submissions.assignment_id) = ? RETURNING id
  `).get(score, extraCredit, feedback, submissionId, body?.manualOverride === true && typeof body?.score === 'number' ? 1 : 0, body?.rubricVersion ?? 0)
  if (!saved) return c.json({error:'Rubric changed. Reload before publishing.',errorCode:'grade_rubric_changed'},409)
  return c.json({ ok: true, score, feedback, released: true })
})

assignmentsRoutes.patch('/assignments/submissions/:id', async (c) => {
  const user = c.get('user')
  const submissionId = c.req.param('id')
  const body = await c.req.json().catch(() => null)
  if (body?.score === undefined || body?.score === null) {
    return c.json({ error: 'Calificación requerida' }, 400)
  }

  const row = (await db.query(`
    SELECT s.id, pa.max_score FROM assignment_submissions s
    JOIN published_assignments pa ON pa.id = s.assignment_id
    WHERE s.id = ? AND pa.teacher_id = ?
  `).get(submissionId, user.sub)) as any
  if (!row) return c.json({ error: 'Entrega no encontrada' }, 404)

  const maxScore = row.max_score ?? 100
  const score = Math.round(Number(body.score))
  if (typeof score !== 'number' || !Number.isFinite(score) || score < 0 || score > maxScore) {
    return c.json({ error: `Calificación inválida (0-${maxScore})` }, 400)
  }

  const release = body.release !== false
  await db.run(`
    UPDATE assignment_submissions
    SET score = ?, feedback = ?, status = 'graded', graded_at = ${db.now},
        grading_method = 'manual', released = ?, ai_score = NULL, ai_feedback = NULL, extra_credit = 0, grading_token = NULL
    WHERE id = ?
  `, [score, body.feedback ? String(body.feedback) : null, release ? 1 : 0, submissionId])
  return c.json({ ok: true, released: release })
})

// Bulk publish all AI-drafted (or any scored) submissions for an assignment
assignmentsRoutes.post('/assignments/:id/publish-all', async (c) => {
  const user = c.get('user')
  const assignmentId = c.req.param('id')
  const body = await c.req.json().catch(() => ({}))

  const assignment = (await db.query(`
    SELECT id, max_score FROM published_assignments WHERE id = ? AND teacher_id = ?
  `).get(assignmentId, user.sub)) as any
  if (!assignment) return c.json({ error: 'Tarea no encontrada' }, 404)

  const maxScore = assignment.max_score ?? 100
  const overrides: Record<string, { score?: number; feedback?: string }> = body?.overrides ?? {}

  const candidates = (await db.query(`
    SELECT id, draft_version, ai_score, ai_feedback, score, feedback, extra_credit
    FROM assignment_submissions
    WHERE assignment_id = ? AND ${releasableSql()}
  `).all(assignmentId)) as any[]

  let published = 0
  for (const sub of candidates) {
    const ov = overrides[sub.id]
    const rawScore = ov?.score !== undefined
      ? Number(ov.score)
      : sub.ai_score == null ? sub.score : sub.ai_score + (sub.extra_credit ?? 0)
    const score = Math.round(Number(rawScore) * 100) / 100
    if (Number.isNaN(score) || score < 0 || score > maxScore + (sub.extra_credit ?? 0)) continue
    const feedback = ov?.feedback ?? sub.ai_feedback ?? sub.feedback ?? null
    const saved = await db.query(`
      UPDATE assignment_submissions
      SET score = ?, feedback = ?, status = 'graded', graded_at = ${db.now}, released = 1, grading_token = NULL, grading_method = COALESCE(grading_method, 'ai')
      WHERE id = ? AND ${releasableSql()} AND (ai_score IS NULL OR draft_version = ?)
    RETURNING id`).get(score, feedback, sub.id, sub.draft_version)
    if (saved) published++
  }

  return c.json({ ok: true, published })
})

// Export assignment grades as CSV data
assignmentsRoutes.get('/assignments/:id/csv', async (c) => {
  const user = c.get('user')
  const assignmentId = c.req.param('id')

  const assignment = (await db.query(`
    SELECT id, title, subject, grade, group_name, max_score, assignment_number,
           assignment_type, questions
    FROM published_assignments WHERE id = ? AND teacher_id = ?
  `).get(assignmentId, user.sub)) as any
  if (!assignment) return c.json({ error: 'Tarea no encontrada' }, 404)

  const submissions = (await db.query(`
    SELECT u.nombre, u.apellido, s.content, s.score, s.feedback, s.status, s.released,
           s.ai_score, s.ai_feedback, s.grading_method, s.grading_error,
           s.question_breakdown, s.submitted_at
    FROM assignment_submissions s
    JOIN users u ON u.id = s.student_id
    WHERE s.assignment_id = ?
    ORDER BY u.apellido, u.nombre
  `).all(assignmentId)) as any[]

  const questions = parseStoredJson<Array<{ text: string }>>(assignment.questions, [], { table: 'published_assignments', rowId: assignmentId })

  const esc = csvCell
  const today = new Date().toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric' })
  const fmtDate = (unix: number | null) =>
    unix ? new Date(unix * 1000).toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''

  // The teacher's own review UI reads score/feedback only once released and
  // ai_score/ai_feedback as the draft — a CSV built the same way exported a
  // blank cell for every ungraded-but-drafted submission, which is most of
  // them, since drafting happens automatically on submit. Export whatever
  // grade actually exists, released or not, and say which kind it is.
  const answerText = (s: any) => {
    if (assignment.assignment_type !== 'qa') return s.content ?? ''
    try {
      const { answers } = JSON.parse(s.content) as { answers: string[] }
      return questions
        .map((q, i) => `P${i + 1}: ${q.text} → ${answers[i]?.trim() || '(sin respuesta)'}`)
        .join(' | ')
    } catch {
      return s.content ?? ''
    }
  }

  const breakdownText = (json: string | null) => {
    if (!json) return ''
    try {
      const qs = JSON.parse(json) as Array<{ question: string; score: number; maxPoints: number }>
      return qs.map((q) => `${q.question}: ${q.score}/${q.maxPoints}`).join(' | ')
    } catch {
      return ''
    }
  }

  const hasBreakdown = submissions.some((s) => s.question_breakdown)

  const header = [
    `Clase:,${esc(`${assignment.grade}° de secundaria - Sección ${assignment.group_name}`)}`,
    `Materia:,${esc(assignment.subject)}`,
    `Tarea:,${esc(assignment.title)}`,
    `Puntaje máximo:,${assignment.max_score}`,
    `Fecha de exportación:,${today}`,
    '',
    [
      'Alumno', 'Calificación', 'Puntaje máximo', 'Porcentaje', 'Estado',
      'Método', 'Fecha de entrega', 'Respuesta del alumno',
      ...(hasBreakdown ? ['Desglose por pregunta'] : []),
      'Observaciones',
    ].join(','),
  ]

  const rows = submissions.map((s: any) => {
    const name = esc(`${s.apellido}, ${s.nombre}`)
    const effectiveScore = s.score !== null ? s.score : s.ai_score
    const effectiveFeedback = s.feedback !== null ? s.feedback : s.ai_feedback
    const score = effectiveScore !== null ? effectiveScore : ''
    const pct = effectiveScore !== null ? `${Math.round((effectiveScore / assignment.max_score) * 100)}%` : ''
    const status = s.released === 1
      ? 'Publicado'
      : s.score !== null
        ? 'Calificado manualmente (sin publicar)'
        : s.ai_score !== null
          ? 'Borrador IA (sin publicar)'
          : s.grading_error
            ? 'Error de calificación'
            : 'Pendiente'
    const method = s.grading_method === 'ai' ? 'IA' : s.grading_method === 'manual' ? 'Manual' : ''
    const date = fmtDate(s.submitted_at)
    const answer = esc(answerText(s))
    const fb = esc(effectiveFeedback)
    const cols = [
      name, score, assignment.max_score, pct, esc(status), esc(method), esc(date), answer,
      ...(hasBreakdown ? [esc(breakdownText(s.question_breakdown))] : []),
      fb,
    ]
    return cols.join(',')
  })

  const filename = `calificaciones_${assignment.subject.replace(/\s+/g, '_')}_${assignment.group_name}_${assignment.grade}grado.csv`
  return c.json({ csv: [...header, ...rows].join('\n'), filename })
})

// ── Pedagogy endpoints ──────────────────────────────────────────────────────

assignmentsRoutes.get('/submissions/:id/file', c => downloadAssignmentFile(c, 'docente'))

assignmentsRoutes.post('/assignments/:id/release-selected', async c => {
  const body = await c.req.json().catch(() => null)
  const ids = body?.submissionIds
  if (!Array.isArray(ids) || !ids.length || ids.length > 1000 || !ids.every(id => typeof id === 'string')) {
    return c.json({error:'Invalid submission selection',errorCode:'grade_invalid_selection'},400)
  }
  const rows = await db.query(`UPDATE assignment_submissions
    SET score = CASE WHEN grading_method = 'manual' THEN score
                     ELSE ROUND(CAST(ai_score + COALESCE(extra_credit, 0) AS NUMERIC), 2) END,
        feedback = CASE WHEN grading_method = 'manual' THEN feedback ELSE ai_feedback END,
        graded_at = ${db.now}, grading_token = NULL, released = 1
    WHERE id IN (${ids.map(() => '?').join(',')}) AND ${releasableSql()}
    AND assignment_id IN (SELECT id FROM published_assignments WHERE id = ? AND teacher_id = ? AND rubric_version = ?)
    RETURNING id`).all(...ids,c.req.param('id'),c.get('user').sub,body.rubricVersion ?? 0)
  return c.json({published:rows.length})
})
