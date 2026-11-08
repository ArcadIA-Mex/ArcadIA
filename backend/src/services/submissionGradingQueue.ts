import { MAX_GRADING_ATTEMPTS } from '@shared/grading/gradingState'
import { withLease, workSignal } from './workLease'
import { processMassGrading } from './massGrading'
import { db } from '../db/runtime'
import { newId } from '../utils/id'
import { extractTextFromDocument } from './documentParser'
import { gradeSubmissionWithAI } from './assignmentGrading'

// The committed submission is the durable job. Claims survive server restarts,
// expire after five minutes, and failed jobs retry at most three times.
export async function processPendingFileGrades() {
  await db.run(`UPDATE assignment_submissions SET grading_token = NULL, grading_error = 'grade_claim_expired'
    WHERE grading_attempts >= ${MAX_GRADING_ATTEMPTS} AND grading_token IS NOT NULL AND grading_started_at < ${db.now} - 300
      AND released = 0 AND status = 'pending'`)
  const candidates = await db.query(`SELECT s.id FROM assignment_submissions s
    JOIN published_assignments a ON a.id = s.assignment_id
    JOIN assignment_files f ON f.submission_id = s.id
    WHERE a.assignment_type = 'upload' AND a.rubric IS NOT NULL AND TRIM(a.rubric) <> ''
      AND s.released = 0 AND s.status = 'pending' AND s.grading_attempts < ${MAX_GRADING_ATTEMPTS}
      AND (s.grading_started_at IS NULL OR
        (s.grading_token IS NULL AND s.grading_started_at < ${db.now} - 60) OR
        s.grading_started_at < ${db.now} - 300)
    ORDER BY s.submitted_at LIMIT 5`).all()
  for (const candidate of candidates) {
    const token = newId()
    const claimed = await db.query(`UPDATE assignment_submissions
      SET grading_token = ?, grading_started_at = ${db.now}, grading_attempts = grading_attempts + 1
      WHERE id = ? AND released = 0 AND status = 'pending' AND grading_attempts < ${MAX_GRADING_ATTEMPTS}
        AND (grading_started_at IS NULL OR (grading_token IS NULL AND grading_started_at < ${db.now} - 60)
          OR grading_started_at < ${db.now} - 300) RETURNING id, assignment_id, grading_attempts`).get(token, candidate.id)
    if (!claimed) continue
    const started = Date.now()
    const trace = { assignmentId: claimed.assignment_id, submissionId: candidate.id, queueAttempt: claimed.grading_attempts }
    await withLease(async () => !!await db.query(`UPDATE assignment_submissions SET grading_started_at = ${db.now} WHERE id = ? AND grading_token = ? AND released = 0 AND status = 'pending' RETURNING id`).get(candidate.id,token), async () => {
      let phase = 'loading'
      console.info('[submission-grading] started', trace)
      try {
        const row = await db.query(`SELECT s.regrade_guidance, a.instructions, a.rubric, a.rubric_plan, a.rubric_version, a.subject, a.max_score,
          f.file_data, f.filename, f.mime_type, d.transcript, d.low_confidence, d.id AS document_id,
          CASE WHEN d.transcript IS NULL THEN d.content_text END AS original FROM assignment_submissions s
          JOIN published_assignments a ON a.id = s.assignment_id
          JOIN assignment_files f ON f.submission_id = s.id LEFT JOIN bulk_grading_documents d ON d.id = f.bulk_document_id WHERE s.id = ?`).get(candidate.id)
        if (!row) throw new Error('Missing submission file')
        phase = 'extraction'
        const document = row.transcript ? {success:true,text:String(row.transcript),lowConfidence:!!row.low_confidence,error:undefined}
          : await extractTextFromDocument(row.original ? JSON.parse(row.original).file.file_data : row.file_data, row.mime_type, row.filename)
        if (row.document_id && !row.transcript && document.success && document.text.trim() && document.text.length <= 60000) {
          await db.run('UPDATE bulk_grading_documents SET transcript = ?, low_confidence = ? WHERE id = ? AND transcript IS NULL', [document.text, document.lowConfidence ? 1 : 0, row.document_id])
        }
        if (document.lowConfidence) {
          await db.run(`UPDATE assignment_submissions SET grading_token = NULL, grading_attempts = 3,
            grading_error = 'grade_uncertain_ocr'
            WHERE id = ? AND grading_token = ? AND released = 0`, [candidate.id, token])
          return
        }
        if (!document.success || !document.text.trim()) throw new Error(document.error || 'No readable text in submission')
        // Never silently grade only the beginning of a long submission.
        if (document.text.length > 60000) throw new Error('Submission is too long for automatic grading; teacher review required')
        console.info('[submission-grading] extracted', {...trace, characters:document.text.length, lowConfidence:document.lowConfidence ?? null, hasRubricPlan:!!row.rubric_plan, elapsedMs:Date.now()-started})
        phase = 'evaluation'
        const grade = await gradeSubmissionWithAI({trace, regradeGuidance:row.regrade_guidance, rubricPlan: row.rubric_plan, assignmentType:'upload', instructions:row.instructions,
          questions:[], rubric:row.rubric, maxScore:row.max_score, subject:row.subject,
          studentName:'Estudiante', submissionContent:document.text})
        workSignal()?.throwIfAborted()
        phase = 'saving'
        const saved = await db.query(`UPDATE assignment_submissions SET ai_score = ?, ai_feedback = ?, grading_audit = ?, grading_method = 'ai', draft_version = ?,
          status = 'graded', grading_error = NULL, grading_token = NULL, graded_at = ${db.now}
          WHERE id = ? AND grading_token = ? AND released = 0 AND status = 'pending' AND (SELECT rubric_version FROM published_assignments WHERE id = assignment_submissions.assignment_id) = ? RETURNING id`).get(
          grade.score, grade.feedback, grade.rubricAudit ?? null, row.rubric_version, candidate.id, token, row.rubric_version)
        console.info(saved ? '[submission-grading] completed' : '[submission-grading] claim superseded', {...trace, elapsedMs:Date.now()-started})
      } catch (error) {
        console.error('[submission-grading] failed', {...trace, phase, elapsedMs:Date.now()-started, errorType:error instanceof Error ? error.name : 'Unknown'})
        await db.run(`UPDATE assignment_submissions SET grading_error = ?, grading_token = NULL
          WHERE id = ? AND grading_token = ? AND released = 0`,
          [phase === 'extraction' ? 'grade_extraction_failed' : 'grade_evaluation_failed', candidate.id, token])
      }
    })
  }
}

// Each queue has its own overlap guard: slow grading must not block matching.
export function startSubmissionGradingWorker() {
  function startLoop(work: () => Promise<void>, label: string) {
    let running = false
    const tick = async () => {
      if (running) return
      running = true
      try { await work() }
      catch (error) { console.error(`[${label}] worker failed`, error instanceof Error ? error.name : 'Unknown error') }
      finally { running = false }
    }
    void tick()
    const timer = setInterval(() => void tick(), 5000)
    timer.unref()
    return () => clearInterval(timer)
  }
  const stopMatching = startLoop(processMassGrading, 'mass-grading')
  const stopGrading = startLoop(processPendingFileGrades, 'submission-grading')
  return () => { stopMatching(); stopGrading() }
}
