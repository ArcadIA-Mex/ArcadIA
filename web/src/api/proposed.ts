/**
 * PROPOSED endpoints — not in the backend yet.
 *
 * The screens for the MVP 1 stories are built against these shapes and served by
 * MSW mocks (src/mocks) until the backend implements them. Every endpoint here is
 * listed in web/API_PROPOSALS.md for review with the backend owner; agree the
 * final shape there and record it in docs/MIGRATION_CONTRACT.md §7.
 */
import { del, get, patch, post, put } from './client';
import type { AssignmentSubmissionsResponse, QuestionType, QuizQuestion } from './endpoints';

// ─── Files (R2) and background jobs — MIGRATION_CONTRACT §3 ──────────────────

export type FilePurpose =
  | 'rubric'
  | 'submission'
  | 'bulk_grading'
  | 'teacher_material'
  | 'textbook'
  | 'class_note'
  | 'roster';

export interface StartUploadResult {
  fileId: string;
  uploadUrl: string;
  headers: Record<string, string>;
  expiresAt: number;
}

export interface FileRecord {
  id: string;
  original_filename: string;
  mime_type: string;
  size_bytes: number;
  status: 'pending' | 'ready' | 'failed' | 'deleted';
  created_at: number;
}

export type JobStatus = 'queued' | 'running' | 'succeeded' | 'failed';

export interface Job<R = Record<string, unknown>> {
  jobId: string;
  type: string;
  status: JobStatus;
  progress_current: number;
  progress_total: number | null;
  result: R | null;
  error_message: string | null;
  attempts: number;
  max_attempts: number;
}

export interface Accepted {
  jobId: string;
  status: JobStatus;
}

export const files = {
  startUpload: (data: { filename: string; mime_type: string; size_bytes: number; purpose: FilePurpose }) =>
    post<StartUploadResult>('/api/files/uploads', data),
  complete: (fileId: string) => post<FileRecord>(`/api/files/${fileId}/complete`, {}),
  downloadUrl: (fileId: string) => get<{ url: string; expiresAt: number }>(`/api/files/${fileId}/download`),
};

export const jobs = {
  get: <R = Record<string, unknown>>(jobId: string) => get<Job<R>>(`/api/jobs/${jobId}`),
  retry: (jobId: string) => post<Accepted>(`/api/jobs/${jobId}/retry`, {}),
};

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

export type ReviewSubmission = AssignmentSubmissionsResponse['submissions'][number] & {
  review: SubmissionReview;
  answers: string[] | null;
};

export interface AssignmentReview {
  assignment: AssignmentSubmissionsResponse['assignment'] & { due_at: number | null; class_size: number };
  rubric: Rubric | null;
  /** Share of max score the AI draft may award; the rest is teacher bonus (US-03). */
  ai_draft_cap: number;
  submissions: ReviewSubmission[];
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

export interface ApproveData {
  score: number;
  bonus_points: number;
  feedback: string;
  criteria?: CriterionScore[];
}

export const review = {
  assignment: (assignmentId: string) => get<AssignmentReview>(`/api/teacher/assignments/${assignmentId}/review`),
  approve: (submissionId: string, data: ApproveData) =>
    post<SubmissionReview>(`/api/teacher/submissions/${submissionId}/approve`, data),
  release: (submissionId: string) => post<SubmissionReview>(`/api/teacher/submissions/${submissionId}/release`, {}),
  approveDrafts: (assignmentId: string) =>
    post<{ approved: number }>(`/api/teacher/assignments/${assignmentId}/approve-drafts`, {}),
  releaseApproved: (assignmentId: string) =>
    post<{ released: number }>(`/api/teacher/assignments/${assignmentId}/release-approved`, {}),
  history: (submissionId: string) => get<GradeAuditEntry[]>(`/api/teacher/submissions/${submissionId}/history`),
};

export const rubrics = {
  parse: (source: { fileId: string } | { text: string }) =>
    post<{ criteria: RubricCriterion[] }>('/api/teacher/rubrics/parse', source),
  save: (assignmentId: string, criteria: RubricCriterion[], sourceFilename?: string | null) =>
    put<Rubric>(`/api/teacher/assignments/${assignmentId}/rubric`, { criteria, source_filename: sourceFilename ?? null }),
  remove: (assignmentId: string) => del(`/api/teacher/assignments/${assignmentId}/rubric`),
};

/** Released result details a student sees (US-02/US-03). */
export interface StudentResultExtras {
  bonus_points?: number;
  criteria?: CriterionScore[] | null;
  teacher_note?: string | null;
}

// ─── US-09 class manager, US-08 prompt caps ──────────────────────────────────

export interface ClassTeacher {
  id: string;
  nombre: string;
  apellido: string;
}

export interface ManagedClass {
  id: string;
  grade: number;
  group_name: string;
  subject: string;
  is_active: number;
  teachers: ClassTeacher[];
  textbook_id: string | null;
  student_count: number;
  graded_work_count: number;
  day_of_week: number | null;
  start_time: string | null;
  end_time: string | null;
}

export interface EnrolledStudent {
  id: string;
  nombre: string;
  apellido: string;
  email: string;
  grade: number | null;
  group_name: string | null;
}

export interface ClassInput {
  grade: number;
  group_name: string;
  subject: string;
  teacher_ids: string[];
  /** US-10/US-12: the class's assigned textbook (null = the SEP book for the subject). */
  textbook_id?: string | null;
}

export const classesAdmin = {
  list: () => get<ManagedClass[]>('/api/admin/managed-classes'),
  create: (data: ClassInput) => post<ManagedClass>('/api/admin/managed-classes', data),
  update: (id: string, data: Partial<ClassInput>) => patch<ManagedClass>(`/api/admin/managed-classes/${id}`, data),
  schedule: (id: string, data: { day_of_week: number; start_time: string; end_time: string } | null) =>
    put<ManagedClass>(`/api/admin/managed-classes/${id}/schedule`, data ?? { clear: true }),
  /** Archives when graded work exists, deletes otherwise. */
  remove: (id: string) => del<{ archived: boolean }>(`/api/admin/managed-classes/${id}`),
  students: (id: string) => get<EnrolledStudent[]>(`/api/admin/managed-classes/${id}/students`),
  enroll: (id: string, studentIds: string[]) =>
    post<{ enrolled: number }>(`/api/admin/managed-classes/${id}/students`, { student_ids: studentIds }),
  unenroll: (id: string, studentId: string) => del(`/api/admin/managed-classes/${id}/students/${studentId}`),
  searchStudents: (q: string) => get<EnrolledStudent[]>(`/api/admin/students/search?q=${encodeURIComponent(q)}`),
};

export interface AiSettings {
  daily_cap: number;
  busca_daily_cap: number;
  class_overrides: Array<{ class_id: string; label: string; daily_cap: number }>;
  resets_at_label: string;
  updated_at: number | null;
  updated_by_name: string | null;
}

export interface AiUsageRow {
  student_id: string;
  nombre: string;
  apellido: string;
  grade: number;
  group_name: string;
  used_today: number;
  cap: number;
}

export const aiSettings = {
  get: () => get<AiSettings>('/api/admin/ai-settings'),
  save: (data: { daily_cap: number; busca_daily_cap: number; class_overrides: Array<{ class_id: string; daily_cap: number }> }) =>
    put<AiSettings>('/api/admin/ai-settings', data),
  usage: () => get<AiUsageRow[]>('/api/admin/ai-usage'),
};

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

export interface MixedQuizResponse {
  questions: MixedQuizQuestion[];
  topic: string;
}

export const quizzes = {
  generate: (data: QuizGenerateInput) => post<MixedQuizResponse>('/api/teacher/quizzes/generate', data),
  regenerateQuestion: (data: QuizGenerateInput & { index: number; type: 'open' | 'mcq'; exclude: string[] }) =>
    post<MixedQuizQuestion>('/api/teacher/quizzes/regenerate-question', data),
  publish: (data: { classId: string; topic: string; questions: MixedQuizQuestion[]; time_limit_minutes: number | null }) =>
    post<{ id: string; quiz_number: number }>('/api/teacher/quizzes/publish-v2', data),
};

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

/** Every quiz question is worth one point; open answers are graded 0, 0.5 or 1. */
export const OPEN_SCORES = [0, 0.5, 1] as const;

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

export interface QuizAttemptReview {
  id: string;
  student_id: string;
  nombre: string;
  apellido: string;
  submitted_at: number;
  /** The timer ran out and the saved answers were submitted for the student. */
  auto_submitted: boolean;
  answers: string[];
  /** Multiple-choice points, scored automatically. */
  mcq_score: number;
  open: OpenAnswerGrade[];
  /** All-multiple-choice attempts are released on submit; any open answer starts as a draft. */
  status: ReviewStatus;
  released_at: number | null;
}

export interface QuizReview {
  quiz: {
    id: string;
    title: string;
    topic: string;
    grade: number;
    group_name: string;
    subject: string;
    time_limit_minutes: number | null;
    created_at: number;
    class_size: number;
  };
  questions: MixedQuizQuestion[];
  attempts: QuizAttemptReview[];
}

/** Extra field on GET /api/teacher/quiz-history quiz rows. */
export interface TeacherQuizHistoryExtras {
  /** Attempts not released yet (draft or approved). */
  pending_review?: number;
}

export const quizReview = {
  get: (quizId: string) => get<QuizReview>(`/api/teacher/quizzes/${quizId}/review`),
  approve: (attemptId: string, open: OpenAnswerResult[]) =>
    post<QuizAttemptReview>(`/api/teacher/quiz-attempts/${attemptId}/approve`, { open }),
  release: (attemptId: string) => post<QuizAttemptReview>(`/api/teacher/quiz-attempts/${attemptId}/release`, {}),
  approveDrafts: (quizId: string) => post<{ approved: number }>(`/api/teacher/quizzes/${quizId}/approve-drafts`, {}),
  releaseApproved: (quizId: string) => post<{ released: number }>(`/api/teacher/quizzes/${quizId}/release-approved`, {}),
};

/** Extra fields on the agent response (US-10). */
export interface AgentResponseExtras {
  /** 'pista' when the question matches an open assignment: hints, not the answer. */
  modo?: 'respuesta' | 'pista' | 'sin_fuente';
  fuentes_detalle?: Array<{ libro: string; materia: string; pagina: number | null; seccion: string | null }>;
}

export const quizAttempts = {
  start: (quizId: string) => post<QuizAttemptSession>(`/api/student/quizzes/${quizId}/start`, {}),
};

// ─── US-01 batch grading, US-04 materials, US-12 textbook requests ───────────

export type MatchStatus = 'matched' | 'unmatched' | 'manual';

export interface BatchDocument {
  id: string;
  filename: string;
  student_id: string | null;
  student_name: string | null;
  match_status: MatchStatus;
  status: 'pending' | 'grading' | 'graded' | 'error';
  ai_score: number | null;
  ai_feedback: string | null;
  error_message: string | null;
  low_confidence: boolean;
  plagiarism: { status: 'clear' | 'possible_match'; source: string | null } | null;
  job_id: string | null;
}

export interface BatchSession {
  assignment_id: string;
  assignment_title: string;
  max_score: number;
  job_id: string | null;
  documents: BatchDocument[];
  roster: Array<{ id: string; nombre: string; apellido: string }>;
}

export const batch = {
  get: (assignmentId: string) => get<BatchSession>(`/api/teacher/assignments/${assignmentId}/batch`),
  addFiles: (assignmentId: string, fileIds: string[]) =>
    post<Accepted>(`/api/teacher/assignments/${assignmentId}/batch`, { file_ids: fileIds }),
  assignStudent: (docId: string, studentId: string) =>
    patch<BatchDocument>(`/api/teacher/batch-documents/${docId}`, { student_id: studentId }),
  retry: (docId: string) => post<Accepted>(`/api/teacher/batch-documents/${docId}/retry`, {}),
  remove: (docId: string) => del(`/api/teacher/batch-documents/${docId}`),
  studentUpload: (assignmentId: string, fileId: string) =>
    post<Accepted>(`/api/student/assignments/${assignmentId}/upload`, { file_id: fileId }),
};

export interface TeacherMaterial {
  id: string;
  title: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  unit_id: string;
  unit_name: string;
  class_ids: string[];
  status: 'processing' | 'ready' | 'failed';
  job_id: string | null;
  created_at: number;
  snippet?: string | null;
}

export const materials = {
  list: (q?: string) => get<TeacherMaterial[]>(`/api/teacher/materials${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  quota: () => get<{ used_bytes: number; limit_bytes: number }>('/api/teacher/materials/quota'),
  create: (data: { file_id: string; title: string; unit_id: string; class_ids: string[] }) =>
    post<{ material: TeacherMaterial } & Accepted>('/api/teacher/materials', data),
  remove: (id: string) => del(`/api/teacher/materials/${id}`),
};

export type TextbookRequestStatus = 'requested' | 'approved' | 'rejected' | 'ingesting' | 'ready';

export interface TextbookRequest {
  id: string;
  title: string;
  edition: string | null;
  isbn: string | null;
  grade: number | null;
  subject: string | null;
  file_id: string | null;
  status: TextbookRequestStatus;
  rejection_reason: string | null;
  school_name: string;
  requested_by_name: string;
  created_at: number;
  updated_at: number;
  chapters: Array<{ title: string; page_start: number; page_end: number }>;
  job_id: string | null;
}

export const textbooks = {
  requests: () => get<TextbookRequest[]>('/api/admin/textbook-requests'),
  request: (data: { title: string; edition?: string; isbn?: string; grade?: number; subject?: string; file_id?: string }) =>
    post<TextbookRequest>('/api/admin/textbook-requests', data),
  staffQueue: () => get<TextbookRequest[]>('/api/staff/textbook-requests'),
  approve: (id: string) => post<TextbookRequest & Accepted>(`/api/staff/textbook-requests/${id}/approve`, {}),
  reject: (id: string, reason: string) => post<TextbookRequest>(`/api/staff/textbook-requests/${id}/reject`, { reason }),
};

export const classNoteFiles = {
  attach: (classId: string, noteDate: string, fileId: string) =>
    post<{ id: string; filename: string; mime_type: string | null; file_size: number | null; file_id: string }>(
      `/api/teacher/class-notes/${classId}/attachments`,
      { note_date: noteDate, file_id: fileId },
    ),
};

// ─── US-06 teacher topics, US-07 school insights, US-11 lessons ──────────────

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

export type BloomLevel = 'remember' | 'understand' | 'apply' | 'analyze' | 'evaluate' | 'create';

export interface SchoolInsights {
  weeks: Array<{ week: string; count: number }>;
  bloom: Array<{ level: BloomLevel; count: number }>;
  by_subject: Array<{ grade: number; subject: string; count: number; top_units: Array<{ unit_name: string; count: number }> }>;
  suppressed_groups: number;
  min_group_size: number;
}

export const insights = {
  school: (params: { grade?: number; subject?: string; from?: string; to?: string }) => {
    const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== '') as Array<[string, string]>);
    return get<SchoolInsights>(`/api/admin/insights${q.size ? `?${q}` : ''}`);
  },
};

/** Where a generated block came from: a textbook page or a page of the teacher's own file. */
export interface SourceRef {
  libro: string;
  pagina: number | null;
  seccion?: string | null;
}

/** A generated block. No sources means ungrounded: flagged, hidden and never exported (TCH-09). */
export interface LessonBlock {
  title: string;
  lines: string[];
  sources: SourceRef[];
}

export interface LessonSection extends LessonBlock {
  minutes: number;
}

export interface LessonPlan {
  id: string;
  unit_name: string;
  grade: number;
  subject: string;
  minutes: number;
  objective: string;
  sections: LessonSection[];
  /** TCH-08 text format: a reading for students, in blocks that each cite their source. */
  reading: LessonBlock[];
  script: string[];
  checks: string[];
  created_at: number;
}

export const lessons = {
  generate: (data: { classId: string; unitId: string; minutes: number; source: 'textbook' | 'materials' }) =>
    post<LessonPlan>('/api/teacher/lessons', data),
  list: () => get<LessonPlan[]>('/api/teacher/lessons'),
  get: (id: string) => get<LessonPlan>(`/api/teacher/lessons/${id}`),
  save: (plan: LessonPlan) => put<LessonPlan>(`/api/teacher/lessons/${plan.id}`, plan),
  regenerateLine: (id: string, target: { section: number; line: number } | { part: 'objective' | 'script' | 'checks'; line: number }) =>
    post<{ text: string }>(`/api/teacher/lessons/${id}/regenerate`, target),
  /** TCH-08: redo one whole section or reading block, keeping the rest. */
  regenerateBlock: (id: string, target: { part: 'sections' | 'reading'; index: number }) =>
    post<LessonBlock & { minutes?: number }>(`/api/teacher/lessons/${id}/regenerate-block`, target),
};

// ─── TCH-07 slide decks ──────────────────────────────────────────────────────

export interface Slide {
  title: string;
  bullets: string[];
  /** Speaker notes for the teacher. */
  notes: string;
  sources: SourceRef[];
}

export interface SlideDeck {
  id: string;
  title: string;
  class_id: string;
  grade: number;
  subject: string;
  unit_id: string;
  unit_name: string;
  /** The teacher's file the deck is grounded in, or null for the class textbook. */
  material_id: string | null;
  source_title: string;
  slides: Slide[];
  created_at: number;
  updated_at: number;
}

export const decks = {
  generate: (data: { classId: string; unitId: string; materialId: string | null; slideCount: number }) =>
    post<SlideDeck>('/api/teacher/decks', data),
  list: () => get<SlideDeck[]>('/api/teacher/decks'),
  get: (id: string) => get<SlideDeck>(`/api/teacher/decks/${id}`),
  save: (deck: SlideDeck) => put<SlideDeck>(`/api/teacher/decks/${deck.id}`, { title: deck.title, slides: deck.slides }),
  regenerateSlide: (id: string, index: number) => post<Slide>(`/api/teacher/decks/${id}/slides/${index}/regenerate`, {}),
  remove: (id: string) => del(`/api/teacher/decks/${id}`),
};

// ─── Public contact form (#38) ───────────────────────────────────────────────

export const publicSite = {
  contact: (data: { name: string; email: string; school: string; role: string; message: string }) =>
    post<{ ok: boolean }>('/api/public/contact', data),
};

// ─── Pilot v1: per-school feature flags ──────────────────────────────────────

/** Features that pilot schools may not have yet. Anything without a key is core. */
export type FeatureKey = 'materials' | 'slides' | 'lessons' | 'topics' | 'trends' | 'learning_insights' | 'agent_evalua';

/** 'on' shows the feature, 'soon' shows it as "Próximamente", 'off' hides it (404). */
export type FeatureState = 'on' | 'soon' | 'off';

export type SchoolFeatures = Record<FeatureKey, FeatureState>;

/**
 * Pilot defaults, served by the mocks and used as the fallback when the call fails.
 * Trends stays 'soon' until the backend limits its analysis to the teacher's own
 * classes (PROJECT_AUDIT H2).
 */
export const DEFAULT_FEATURES: SchoolFeatures = {
  materials: 'soon',
  slides: 'soon',
  lessons: 'soon',
  topics: 'soon',
  trends: 'soon',
  learning_insights: 'soon',
  agent_evalua: 'soon',
};

export const FEATURE_KEYS = Object.keys(DEFAULT_FEATURES) as FeatureKey[];

export const features = {
  /** Scoped to the caller's school by the token. Unknown keys fall back to DEFAULT_FEATURES. */
  get: () => get<Partial<SchoolFeatures>>('/api/school/features'),
  /** "Me interesa" on a Próximamente screen. Idempotent per user and feature. */
  interest: (feature: FeatureKey) => post<{ ok: boolean }>('/api/feature-interest', { feature }),
};

// ─── Pilot v1: CSV roster import (#54) ───────────────────────────────────────

export interface RosterRow {
  nombre: string;
  apellido: string;
  email: string;
  rol: 'estudiante' | 'docente';
  /** Grade code as stored (6–8 secundaria, 10–12 preparatoria); null for teachers. */
  grado: number | null;
  grupo: string | null;
}

export interface RosterImportResult {
  dry_run: boolean;
  /** Rows that would be (dry run) or were created. */
  valid: number;
  created: number;
  /** Server-side problems, e.g. an email that already has an account. `row` is 1-based, as in the file. */
  errors: Array<{ row: number; field: keyof RosterRow | null; message: string }>;
  /** Commit only: one single-use activation code per new account, used on /registro to set a password. */
  accounts: Array<{ row: number; email: string; activation_code: string }>;
}

export const roster = {
  /** Rows carry their 1-based line number in the file so errors can point back to it. */
  import: (rows: Array<RosterRow & { row: number }>, dryRun: boolean) =>
    post<RosterImportResult>('/api/admin/users/import', { rows, dry_run: dryRun }),
};

// ─── Pilot v1: privacy notice acknowledgement and parental consent (#51) ─────

export const privacyAck = {
  get: () => get<{ version: string | null; acknowledged_at: number | null }>('/api/me/privacy-ack'),
  acknowledge: (version: string) => post<{ version: string; acknowledged_at: number }>('/api/me/privacy-ack', { version }),
};

export type ConsentStatus = 'pending' | 'granted' | 'revoked';

/** Extra fields on GET /api/admin/users rows for students. */
export interface AdminUserConsentExtras {
  consent_status?: ConsentStatus;
  consent_guardian_name?: string | null;
  consent_updated_at?: number | null;
}

export const consent = {
  /** The school records the signed paper form; ArcadIA only stores the status. */
  set: (userId: string, data: { status: 'granted' | 'revoked'; guardian_name?: string }) =>
    post<Required<AdminUserConsentExtras>>(`/api/admin/users/${userId}/consent`, data),
};
