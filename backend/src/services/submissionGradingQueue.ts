import { MAX_GRADING_ATTEMPTS } from '@shared/grading/gradingState'
import { withLease, workSignal } from './workLease'
import { processMassGrading } from './massGrading'
import { db } from '../db/runtime'
import { newId } from '../utils/id'
import { extractTextFromDocument } from './documentParser'
import { gradeSubmissionWithAI } from './assignmentGrading'
import { errorName, log, withRequestId } from '../utils/logger'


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
    // Runs outside any HTTP request, so give the job its own id: the ai.* lines
    // it writes then group with its grading.file.* lines.
    await withRequestId(`grading-${candidate.id}-a${claimed.grading_attempts}`, () => withLease(async () => !!await db.query(`UPDATE assignment_submissions SET grading_started_at = ${db.now} WHERE id = ? AND grading_token = ? AND released = 0 AND status = 'pending' RETURNING id`).get(candidate.id,token), async () => {
      let phase = 'loading'
      let fileType: string | undefined
      log.debug('grading.file.started', trace)
      try {
        const row = await db.query(`SELECT s.regrade_guidance, a.instructions, a.rubric, a.rubric_plan, a.rubric_version, a.subject, a.max_score,
          f.file_data, f.filename, f.mime_type, d.transcript, d.low_confidence, d.id AS document_id,
          CASE WHEN d.transcript IS NULL THEN d.content_text END AS original FROM assignment_submissions s
          JOIN published_assignments a ON a.id = s.assignment_id
          JOIN assignment_files f ON f.submission_id = s.id LEFT JOIN bulk_grading_documents d ON d.id = f.bulk_document_id WHERE s.id = ?`).get(candidate.id)
        if (!row) throw new Error('Missing submission file')
        fileType = row.mime_type
        phase = 'extraction'
        const document = row.transcript ? {success:true,text:String(row.transcript),lowConfidence:!!row.low_confidence,error:undefined}
          : await extractTextFromDocument(row.original ? JSON.parse(row.original).file.file_data : row.file_data, row.mime_type, row.filename)
        if (row.document_id && !row.transcript && document.success && document.text.trim() && document.text.length <= 60000) {
          await db.run('UPDATE bulk_grading_documents SET transcript = ?, low_confidence = ? WHERE id = ? AND transcript IS NULL', [document.text, document.lowConfidence ? 1 : 0, row.document_id])
        }
        if (document.lowConfidence) {
          await db.run(`UPDATE assignment_submissions SET grading_token = NULL, grading_attempts = ?,
            grading_error = 'grade_uncertain_ocr'
            WHERE id = ? AND grading_token = ? AND released = 0`, [MAX_GRADING_ATTEMPTS, candidate.id, token])
          // Left for the teacher on purpose: the transcript is too uncertain to grade.
          log.info('grading.file.needs_review', { ...trace, fileType, reason: 'uncertain_ocr', ms: Date.now() - started })
          return
        }
        if (!document.success || !document.text.trim()) throw new Error(document.error || 'No readable text in submission')
        // Never silently grade only the beginning of a long submission.
        if (document.text.length > 60000) throw new Error('Submission is too long for automatic grading; teacher review required')
        log.debug('grading.file.extracted', {...trace, fileType, characters:document.text.length, lowConfidence:document.lowConfidence ?? null, hasRubricPlan:!!row.rubric_plan, ms:Date.now()-started})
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
        // Superseded: the rubric changed or the teacher took over while this job ran.
        log.info(saved ? 'grading.file.graded' : 'grading.file.superseded', {...trace, fileType, ms:Date.now()-started})
      } catch (error) {
        if (workSignal()?.aborted) {
          // The lease ran out (another worker may have reclaimed the job): not a failure of this file.
          log.info('grading.file.superseded', {...trace, fileType, stage: phase, reason: 'lease_lost', ms: Date.now() - started})
        } else {
          const final = claimed.grading_attempts >= MAX_GRADING_ATTEMPTS
          // Error class only, at every stage: an evaluation message can quote the model's reply,
          // and a loading error can quote the stored file. The AI cause is in the ai.* lines.
          log[final ? 'error' : 'warn']('grading.file.failed', {
            ...trace, final, stage: phase, fileType, ms: Date.now() - started, errorClass: errorName(error),
          })
        }
        // Unchanged for both: the token guard makes it a no-op once another worker holds the job.
        await db.run(`UPDATE assignment_submissions SET grading_error = ?, grading_token = NULL
          WHERE id = ? AND grading_token = ? AND released = 0`,
          [phase === 'extraction' ? 'grade_extraction_failed' : 'grade_evaluation_failed', candidate.id, token])
      }
    }))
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
      catch (error) { log.error('grading.worker_failed', { worker: label, error }) }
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
