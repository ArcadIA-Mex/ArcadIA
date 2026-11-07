/**
 * Grading statuses and the one set of eligibility rules for release, bulk release, retry and regrade.
 * The predicates here drive the UI flags (and the mocks). backend/src/services/gradingEligibility.ts
 * writes the same rules as SQL for the routes, and gradingEligibility.test.ts checks the two agree.
 */

export type SubmissionStatus = 'pending' | 'graded'
export type GradingMethod = 'ai' | 'manual'
export type GradingState = 'returned' | 'pending' | 'grading' | 'failed' | 'queued'
/** Status of an uploaded paper while it is matched to a student. */
export type PaperStatus = 'pending' | 'grading' | 'graded' | 'error'

/** Automatic grading stops after this many attempts and the paper shows as failed. */
export const MAX_GRADING_ATTEMPTS = 3
/** The transcript was too uncertain to grade; the teacher must review it, so retry is not offered. */
export const UNCERTAIN_OCR = 'grade_uncertain_ocr'

export interface GradingAssignment {
  assignment_type: string
  rubric: string | null
  rubric_version: number
}

export interface GradingRow {
  grading_error?: string | null
  released: number
  status: SubmissionStatus
  ai_score: number | null
  score: number | null
  grading_method: GradingMethod | null
  grading_token: string | null
  grading_attempts: number
  draft_version: number
  filename: string | null
}

export interface GradingFlags {
  state: GradingState
  reviewRequired: boolean
  canRetry: boolean
  canRelease: boolean
  canRegrade: boolean
}

/** File grading needs an upload assignment, a rubric and an uploaded file. */
export function fileGradingEligible(assignment: GradingAssignment, row: Pick<GradingRow, 'filename'>) {
  return assignment.assignment_type === 'upload' && !!assignment.rubric?.trim() && !!row.filename
}

/** An AI draft only counts while it was made with the assignment's current rubric version. */
export function hasCurrentDraft(assignment: GradingAssignment, row: GradingRow) {
  return row.ai_score != null && row.draft_version === assignment.rubric_version
}

export function hasManualDraft(row: GradingRow) {
  return row.grading_method === 'manual' && row.score != null
}

/** A graded paper with no live grading claim and a usable draft. Individual confirm accepts this, which lets a teacher update a released grade. */
export function hasReadyDraft(assignment: GradingAssignment, row: GradingRow) {
  return row.status === 'graded' && !row.grading_token && (hasCurrentDraft(assignment, row) || hasManualDraft(row))
}

/** Release, bulk release and publish-all: a ready draft that is not released yet. */
export function canRelease(assignment: GradingAssignment, row: GradingRow) {
  return !row.released && hasReadyDraft(assignment, row)
}

/** Retry: a pending file paper whose grading failed for a reason other than an uncertain transcript. */
export function canRetry(assignment: GradingAssignment, row: GradingRow) {
  return fileGradingEligible(assignment, row) && !row.released && row.status === 'pending' && !row.grading_token
    && !!row.grading_error && row.grading_error !== UNCERTAIN_OCR
}

/** Regrade: a releasable file paper whose AI draft matches the current rubric. */
export function canRegrade(assignment: GradingAssignment, row: GradingRow) {
  return fileGradingEligible(assignment, row) && canRelease(assignment, row) && hasCurrentDraft(assignment, row)
}

export function gradingState(assignment: GradingAssignment, row: GradingRow): GradingFlags {
  const eligible = fileGradingEligible(assignment, row)
  let state: GradingState
  if (row.released) state = 'returned'
  else if (row.status !== 'pending' || !eligible) state = 'pending'
  else if (row.grading_token) state = 'grading'
  else if (row.grading_attempts >= MAX_GRADING_ATTEMPTS) state = 'failed'
  else state = 'queued'
  return {
    state,
    reviewRequired: row.grading_error === UNCERTAIN_OCR,
    canRetry: canRetry(assignment, row),
    canRelease: canRelease(assignment, row),
    canRegrade: canRegrade(assignment, row),
  }
}
