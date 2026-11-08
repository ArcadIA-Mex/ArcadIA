import type { GradingFlags, PaperStatus, SubmissionStatus } from './gradingState'

/** Response shapes for the mass grading routes, used by the backend handlers, the web client and the mocks. */

/** Most papers one assignment accepts. A class is about 40 students, plus a few retakes. */
export const MAX_MASS_GRADING_PAPERS = 45

export interface GradeStatusSubmission extends GradingFlags {
  id: string
  status: SubmissionStatus
  released: number
  graded_at: number | null
  /** 1 while a grading claim is live. */
  active: number
}

/** GET /api/teacher/mass-grading/:assignmentId/grade-status */
export interface GradeStatusResponse {
  submissions: GradeStatusSubmission[]
  /** True while uploaded papers are still being matched to students. */
  matchingActive: boolean
}

export interface MassGradingPaper {
  id: string
  filename: string
  status: PaperStatus
  /** An error code, or `suggested:<studentId>` when the name match was uncertain. */
  error_message: string | null
  /** The matched student's id (the column name predates matching by id). */
  student_name: string | null
  assigned_name?: string | null
}

export interface MassGradingStudent {
  id: string
  nombre: string
  apellido: string
}

/** GET /api/teacher/mass-grading/:assignmentId */
export interface MassGradingProgress {
  canUpload: boolean
  documents: MassGradingPaper[]
  unassigned: MassGradingStudent[]
}

/** POST retry, retry-grading and regrade routes */
export interface QueuedResponse {
  queued: number
}
