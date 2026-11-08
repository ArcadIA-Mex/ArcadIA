import { UNCERTAIN_OCR } from '@shared/grading/gradingState'

/**
 * SQL versions of the eligibility rules in shared/grading/gradingState.ts (hasReadyDraft, canRelease, canRetry, canRegrade).
 * Routes put these straight into the WHERE of their UPDATE, so the rule is re-checked on the row being
 * written, not on an earlier read. tests/unit/gradingEligibility.test.ts runs both versions over the same
 * rows, so change them together.
 *
 * `s` is how the statement refers to assignment_submissions: an alias, or the table name in an UPDATE.
 */

const currentRubricVersion = (s: string) => `(SELECT rubric_version FROM published_assignments WHERE id = ${s}.assignment_id)`

const fileGradingEligible = (s: string) => `EXISTS (SELECT 1 FROM published_assignments pa
    WHERE pa.id = ${s}.assignment_id AND pa.assignment_type = 'upload' AND TRIM(pa.rubric) <> '')
  AND EXISTS (SELECT 1 FROM assignment_files f WHERE f.submission_id = ${s}.id)`

const currentDraft = (s: string) => `(${s}.ai_score IS NOT NULL AND ${s}.draft_version = ${currentRubricVersion(s)})`
const manualDraft = (s: string) => `(${s}.grading_method = 'manual' AND ${s}.score IS NOT NULL)`

/** A graded paper with no live grading claim and a usable draft. Individual confirm uses this, so a teacher can update a released grade. */
export const readyDraftSql = (s = 'assignment_submissions') =>
  `(${s}.status = 'graded' AND ${s}.grading_token IS NULL AND (${currentDraft(s)} OR ${manualDraft(s)}))`

/** Bulk release and publish-all: a ready draft that is not released yet. */
export const releasableSql = (s = 'assignment_submissions') => `(${s}.released = 0 AND ${readyDraftSql(s)})`

/** Retry after a grading failure. */
export const retryableSql = (s = 'assignment_submissions') =>
  `(${fileGradingEligible(s)} AND ${s}.released = 0 AND ${s}.status = 'pending' AND ${s}.grading_token IS NULL
    AND ${s}.grading_error IS NOT NULL AND ${s}.grading_error <> '${UNCERTAIN_OCR}')`

/** Regrade of an AI draft. */
export const regradableSql = (s = 'assignment_submissions') =>
  `(${fileGradingEligible(s)} AND ${releasableSql(s)} AND ${currentDraft(s)})`

