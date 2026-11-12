import { db } from '../db/runtime'
import { newId } from '../utils/id'
import { extractTextFromDocument } from './documentParser'
import { gradeSubmissionWithAI } from './assignmentGrading'
import { errorName, log, withRequestId } from '../utils/logger'

const MAX_GRADING_ATTEMPTS = 3

// The committed submission is the durable job. Claims survive server restarts,
// expire after five minutes, and failed jobs retry at most three times.
export async function processPendingFileGrades() {
  const candidates = await db.query(`SELECT s.id FROM assignment_submissions s
    JOIN published_assignments a ON a.id = s.assignment_id
    JOIN assignment_files f ON f.submission_id = s.id
    WHERE a.assignment_type = 'upload' AND a.rubric IS NOT NULL AND TRIM(a.rubric) <> ''
      AND s.released = 0 AND s.status = 'pending' AND s.grading_attempts < 3
      AND (s.grading_started_at IS NULL OR
        (s.grading_token IS NULL AND s.grading_started_at < ${db.now} - 60) OR
        s.grading_started_at < ${db.now} - 300)
    ORDER BY s.submitted_at LIMIT 5`).all()
  for (const candidate of candidates) {
    const token = newId()
    const claimed = await db.query(`UPDATE assignment_submissions
      SET grading_token = ?, grading_started_at = ${db.now}, grading_attempts = grading_attempts + 1
      WHERE id = ? AND released = 0 AND status = 'pending' AND grading_attempts < 3
        AND (grading_started_at IS NULL OR (grading_token IS NULL AND grading_started_at < ${db.now} - 60)
          OR grading_started_at < ${db.now} - 300) RETURNING id, grading_attempts`).get(token, candidate.id) as { id: string; grading_attempts: number } | null
    if (!claimed) continue
    // Runs outside any HTTP request, so give the job its own id: the ai.* lines
    // it writes then group with its grading.file.* line.
    await withRequestId(`grading-${candidate.id}-a${claimed.grading_attempts}`, () => gradeOne(candidate.id, token, claimed.grading_attempts))
  }
}

type Stage = 'load' | 'extract' | 'grade'

async function gradeOne(submissionId: string, token: string, attempt: number) {
  const started = performance.now()
  let stage: Stage = 'load'
  let fileType: string | undefined
  try {
    const row = await db.query(`SELECT a.instructions, a.rubric, a.subject, a.max_score,
      f.file_data, f.filename, f.mime_type FROM assignment_submissions s
      JOIN published_assignments a ON a.id = s.assignment_id
      JOIN assignment_files f ON f.submission_id = s.id WHERE s.id = ?`).get(submissionId) as any
    if (!row) return
    fileType = row.mime_type
    stage = 'extract'
    const document = await extractTextFromDocument(row.file_data, row.mime_type, row.filename)
    if (!document.success || !document.text.trim()) throw new Error(document.error || 'No readable text in submission')
    // Never silently grade only the beginning of a long submission.
    if (document.text.length > 60000) throw new Error('Submission is too long for automatic grading; teacher review required')
    stage = 'grade'
    const grade = await gradeSubmissionWithAI({assignmentType:'upload', instructions:row.instructions,
      questions:[], rubric:row.rubric, maxScore:row.max_score, subject:row.subject,
      studentName:'Estudiante', submissionContent:document.text})
    await db.run(`UPDATE assignment_submissions SET ai_score = ?, ai_feedback = ?, grading_method = 'ai',
      status = 'graded', grading_error = NULL, grading_token = NULL, graded_at = ${db.now}
      WHERE id = ? AND grading_token = ? AND released = 0 AND status = 'pending'`,
      [grade.score, grade.feedback, submissionId, token])
    log.info('grading.file.graded', { submissionId, attempt, fileType, ms: Math.round(performance.now() - started) })
  } catch (error) {
    await db.run(`UPDATE assignment_submissions SET grading_error = ?, grading_token = NULL
      WHERE id = ? AND grading_token = ? AND released = 0`,
      ['Automatic grading could not read or evaluate this file. Retry grading or review it manually.', submissionId, token])
    const final = attempt >= MAX_GRADING_ATTEMPTS
    log[final ? 'error' : 'warn']('grading.file.failed', {
      submissionId, attempt, final, stage, fileType, ms: Math.round(performance.now() - started),
      // A grade-stage message can quote the model's reply (which may echo the
      // student's work); the cause is in the ai.* lines under this job's id.
      ...(stage === 'grade' ? { reason: errorName(error) } : { error }),
    })
  }
}

export function startSubmissionGradingWorker() {
  let running = false
  const tick = async () => {
    if (running) return
    running = true
    try { await processPendingFileGrades() }
    catch (error) { log.error('grading.worker_failed', { error }) }
    finally { running = false }
  }
  void tick()
  const timer = setInterval(() => void tick(), 5000)
  timer.unref()
  return () => clearInterval(timer)
}
