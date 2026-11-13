/**
 * Response fields and endpoints the screens use that the backend doesn't fully have yet.
 * The MSW mocks (src/mocks) serve them in demo and test builds. The full contracts are in
 * docs/API_PROPOSALS.md; when the backend implements one, move its types to endpoints.ts.
 */
import { get } from './client';
import type { QuestionType, QuizQuestion } from './endpoints';

// ─── US-03 grade review and US-02 rubrics ────────────────────────────────────

export type ReviewStatus = 'ungraded' | 'draft' | 'approved' | 'released';

export interface RubricLevel {
  label: string;
  points: number;
  description?: string;
}

export interface RubricCriterion {
  id: string;
  name: string;
  description?: string;
  max_points: number;
  levels?: RubricLevel[];
}

export interface Rubric {
  id: string;
  criteria: RubricCriterion[];
  source_filename: string | null;
}

export interface CriterionScore {
  criterion_id: string;
  name: string;
  score: number;
  max_points: number;
  comment: string;
}

export interface SubmissionReview {
  status: ReviewStatus;
  /** The AI's draft, kept even after the teacher edits (US-03 history). */
  original_ai_score: number | null;
  /** Base score before bonus. */
  score: number | null;
  bonus_points: number;
  feedback: string | null;
  criteria: CriterionScore[] | null;
  approved_at: number | null;
  released_at: number | null;
}

export interface GradeAuditEntry {
  id: string;
  action: 'ai_draft' | 'edit' | 'approve' | 'release';
  actor_name: string;
  at: number;
  old_score: number | null;
  new_score: number | null;
  note: string | null;
}

// ─── US-05 quiz settings and timed attempts, US-10 hint mode ─────────────────

export interface QuizGenerateInput {
  classId: string;
  tocItemId?: string;
  topic: string;
  count: number;
  /** Share of open questions, 0–1 in 0.1 steps. */
  open_ratio: number;
  language: 'es' | 'en';
}

export interface MixedQuizQuestion extends QuizQuestion {
  type: Extract<QuestionType, 'open' | 'mcq'>;
  fuentes: Array<{ libro: string; pagina: number | null; seccion?: string | null }>;
}

export interface QuizAttemptSession {
  started_at: number;
  deadline_at: number | null;
  server_now: number;
}

/** Extra fields on the student quiz detail for timed, mixed quizzes (US-05). */
export interface StudentQuizExtras {
  time_limit_minutes: number | null;
  question_types: Array<'open' | 'mcq'>;
  session: QuizAttemptSession | null;
  /** Open answers wait for teacher review before counting. */
  open_pending: boolean;
  /** The teacher's grades for open answers, only once the attempt is released. */
  open_results: OpenAnswerResult[] | null;
}

export interface OpenAnswerResult {
  question_index: number;
  score: number;
  feedback: string | null;
}

/** One open answer on a quiz attempt: the AI draft and the teacher's grade (US-05, BE-04). */
export interface OpenAnswerGrade {
  question_index: number;
  ai_score: number | null;
  ai_feedback: string | null;
  score: number | null;
  feedback: string | null;
}

/** Extra field on GET /api/teacher/quiz-history quiz rows. */
export interface TeacherQuizHistoryExtras {
  /** Attempts not released yet (draft or approved). */
  pending_review?: number;
}

/** Extra fields on the agent response (US-10). */
export interface AgentResponseExtras {
  /** 'pista' when the question matches an open assignment: hints, not the answer. */
  modo?: 'respuesta' | 'pista' | 'sin_fuente';
  fuentes_detalle?: Array<{ libro: string; materia: string; pagina: number | null; seccion: string | null; externa?: boolean }>;
}

// ─── US-06 teacher topics ─────────────────────────────────────────────────────

export interface UnitTopics {
  unit_id: string;
  unit_name: string;
  prompt_count: number;
  topics: Array<{ label: string; count: number; examples: string[] }>;
}

export const topics = {
  forClass: (classId: string, days: 7 | 30) =>
    get<{ refreshed_at: number; units: UnitTopics[] }>(`/api/teacher/topics?classId=${classId}&days=${days}`),
};
