import AsyncStorage from '@react-native-async-storage/async-storage';
import { ApiError, classifyFetchError, isAbortError } from './errors';

// Re-exported so existing `import { ApiError } from '@/lib/api'` keeps working.
export { ApiError, NetworkError, messageForError, isRetryable } from './errors';

export const API_BASE = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3001';

const TOKEN_KEY = 'arcadia.token';

export async function getToken(): Promise<string | null> {
  return AsyncStorage.getItem(TOKEN_KEY);
}

export async function setToken(token: string): Promise<void> {
  await AsyncStorage.setItem(TOKEN_KEY, token);
}

export async function clearToken(): Promise<void> {
  await AsyncStorage.removeItem(TOKEN_KEY);
}

/**
 * Client-side request budget.
 *
 * Deliberately below the server's 120s idleTimeout so a slow request surfaces
 * as a clean typed timeout rather than a socket the server closed underneath
 * us — the latter reaches the UI as an untranslated "Load failed". Generation
 * legitimately takes tens of seconds, so this cannot be much tighter.
 */
const DEFAULT_TIMEOUT_MS = 90_000;

export interface RequestOptions extends RequestInit {
  timeoutMs?: number;
}

async function request<T = unknown>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const token = await getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const { timeoutMs, signal: callerSignal, ...init } = options;
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs ?? DEFAULT_TIMEOUT_MS);

  // Let a caller cancel too (navigating away, superseding an earlier request).
  const onCallerAbort = () => controller.abort();
  callerSignal?.addEventListener('abort', onCallerAbort);

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, { ...init, headers, signal: controller.signal });
  } catch (err) {
    // A caller-driven abort is not a failure — let it propagate untouched.
    if (isAbortError(err) && !timedOut) throw err;
    throw classifyFetchError(err, timedOut);
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener('abort', onCallerAbort);
  }

  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: 'Error de red' })) as { error?: string };
    throw new ApiError(body.error ?? 'Error desconocido', res.status, body);
  }
  return res.json() as Promise<T>;
}

export function get<T = unknown>(path: string): Promise<T> {
  return request<T>(path, { method: 'GET' });
}

export function post<T = unknown>(path: string, data?: unknown): Promise<T> {
  return request<T>(path, { method: 'POST', body: JSON.stringify(data) });
}

export function put<T = unknown>(path: string, data?: unknown): Promise<T> {
  return request<T>(path, { method: 'PUT', body: JSON.stringify(data) });
}

export function patch<T = unknown>(path: string, data?: unknown): Promise<T> {
  return request<T>(path, { method: 'PATCH', body: JSON.stringify(data) });
}

export function del<T = unknown>(path: string): Promise<T> {
  return request<T>(path, { method: 'DELETE' });
}

// Auth endpoints
export const auth = {
  login: (email: string, password: string) =>
    post<{ token: string; user: ApiUser }>('/api/auth/login', { email, password }),
  register: (data: RegisterData) =>
    post<{ token: string; user: ApiUser }>('/api/auth/register', data),
  me: () => get<ApiUser>('/api/auth/me'),
  changePassword: (currentPassword: string, newPassword: string) =>
    post('/api/auth/change-password', { currentPassword, newPassword }),
};

// Student endpoints
export const student = {
  agent: (agent: AgentName, prompt: string, opts?: AgentOptions) =>
    post<AgentResponse>('/api/student/agent', { agent, prompt, ...opts }),
  limits: () => get<LimitsResponse>('/api/student/limits'),
  stats: () => get<StudentStats>('/api/student/stats'),
  history: () => get<PromptLog[]>('/api/student/history'),
  toc: (subject: string) =>
    get<TocItem[]>(`/api/student/toc/${encodeURIComponent(subject)}`),
  books: () => get<BookInfo[]>('/api/student/books'),
  tocByBook: (bookTitle: string) =>
    get<TocItem[]>(`/api/student/toc-book/${encodeURIComponent(bookTitle)}`),
  work: () => get<StudentWork>('/api/student/work'),
  quizHistory: (subject?: string) =>
    get<StudentQuizHistoryItem[]>(
      `/api/student/quiz-history${subject ? `?subject=${encodeURIComponent(subject)}` : ''}`,
    ),
  schedule: () => get<ScheduleClassRow[]>('/api/student/schedule'),
  quiz: (id: string) => get<StudentQuizDetail>(`/api/student/quizzes/${id}`),
  submitQuiz: (id: string, answers: string[]) =>
    post<QuizSubmitResult>(`/api/student/quizzes/${id}/submit`, { answers }),
  assignment: (id: string) => get<StudentAssignmentDetail>(`/api/student/assignments/${id}`),
  submitAssignment: (id: string, data: { content?: string; answers?: string[] }) =>
    post<AssignmentSubmitResult>(`/api/student/assignments/${id}/submit`, data),
};

// Teacher endpoints
export const teacher = {
  classes: () => get<ClassRow[]>('/api/teacher/classes'),
  classById: (id: string) => get<ClassRow>(`/api/teacher/classes/${id}`),
  createClass: (data: { grade: number; group_name: string; subject: string }) =>
    post('/api/teacher/classes', data),
  monitor: (params?: MonitorParams) =>
    get<MonitorRow[]>(`/api/teacher/monitor${toQuery(params as Record<string, unknown>)}`),
  dashboard: () => get<TeacherDashboard>('/api/teacher/dashboard'),
  classActivity: (grade: number, group: string) =>
    get<ClassActivity>(`/api/teacher/class-activity?grade=${grade}&group=${encodeURIComponent(group)}`),
  studentDetail: (studentId: string) =>
    get<StudentDetailResponse>(`/api/teacher/student/${studentId}`),
  trends: (params?: { grade?: number; group?: string; days?: number; from?: number; to?: number }) =>
    get<TrendsData>(`/api/teacher/trends${toQuery(params)}`),
  limits: (params?: { grade?: number; group?: string }) =>
    get<PromptLimit[]>(`/api/teacher/limits${toQuery(params)}`),
  setLimits: (data: SetLimitsData) => put('/api/teacher/limits', data),
  concepts: () => get<KeyConcept[]>('/api/teacher/concepts'),
  setConcepts: (data: SetConceptsData) => put('/api/teacher/concepts', data),
  bookContext: (grade: number, subject: string) =>
    get<BookContextResponse>(
      `/api/teacher/book-context?grade=${grade}&subject=${encodeURIComponent(subject)}`,
    ),
  curriculum: (classId: string) =>
    get<CurriculumResponse>(`/api/teacher/curriculum?classId=${encodeURIComponent(classId)}`),
  quiz: (
    topic: string,
    grade: number,
    subject: string,
    questions?: number,
    language?: 'en' | 'es',
  ) =>
    post<QuizResponse>('/api/teacher/quiz', { topic, grade, subject, questions, language }),
  publishQuiz: (data: PublishQuizData) =>
    post<PublishedQuizMeta>('/api/teacher/quizzes/publish', data),
  publishedQuizzes: () => get<PublishedQuizListItem[]>('/api/teacher/quizzes'),
  quizHistory: (params?: TeacherQuizHistoryParams) =>
    get<TeacherQuizHistoryResponse>(`/api/teacher/quiz-history${toQuery(params as Record<string, unknown>)}`),
  deletePublishedQuiz: (id: string) => del(`/api/teacher/quizzes/${id}`),
  deleteQuizAttempt: (attemptId: string) => del(`/api/teacher/quiz-attempts/${attemptId}`),
  generateAssignment: (data: GenerateAssignmentData) =>
    post<GenerateAssignmentResult>('/api/teacher/assignments/generate', data),
  createAssignment: (data: CreateAssignmentData) =>
    post<PublishedAssignmentMeta>('/api/teacher/assignments', data),
  assignments: () => get<TeacherAssignmentListItem[]>('/api/teacher/assignments'),
  assignmentSubmissions: (id: string) =>
    get<AssignmentSubmissionsResponse>(`/api/teacher/assignments/${id}/submissions`),
  aiGradeAssignment: (assignmentId: string, rubric: string, maxScore?: number) =>
    post<AIGradeAssignmentResult>(`/api/teacher/assignments/${assignmentId}/ai-grade`, { rubric, maxScore }),
  confirmSubmissionGrade: (submissionId: string, score?: number, feedback?: string) =>
    post<{ ok: boolean; score: number; feedback: string | null; released: boolean }>(
      `/api/teacher/assignments/submissions/${submissionId}/confirm`,
      { score, feedback },
    ),
  gradeSubmission: (submissionId: string, score: number, feedback?: string, release = true) =>
    patch(`/api/teacher/assignments/submissions/${submissionId}`, { score, feedback, release }),
  publishAllGrades: (id: string, overrides?: Record<string, { score?: number; feedback?: string }>) =>
    post<{ ok: boolean; published: number }>(`/api/teacher/assignments/${id}/publish-all`, { overrides }),
  assignmentCsv: (id: string) =>
    get<{ csv: string; filename: string }>(`/api/teacher/assignments/${id}/csv`),
  deletePublishedAssignment: (id: string) => del(`/api/teacher/assignments/${id}`),

  // ── Bulk grading ──────────────────────────────────────────────────────────
  bulkGradeSessions: () =>
    get<BulkGradeSession[]>('/api/teacher/bulk-grade/sessions'),
  createBulkGradeSession: (data: CreateBulkSessionData) =>
    post<{ id: string }>('/api/teacher/bulk-grade/sessions', data),
  getBulkGradeSession: (id: string) =>
    get<BulkGradeSessionDetail>(`/api/teacher/bulk-grade/sessions/${id}`),
  uploadBulkDocuments: (sessionId: string, documents: BulkDocumentUpload[]) =>
    post<BulkUploadResult>(`/api/teacher/bulk-grade/sessions/${sessionId}/documents`, { documents }),
  gradeBulkSession: (sessionId: string) =>
    post<BulkGradeResult>(`/api/teacher/bulk-grade/sessions/${sessionId}/grade`, {}),
  bulkGradeCsv: (sessionId: string) =>
    get<{ csv: string; filename: string }>(`/api/teacher/bulk-grade/sessions/${sessionId}/csv`),
  deleteBulkDocument: (docId: string) => del(`/api/teacher/bulk-grade/documents/${docId}`),
  updateBulkDocument: (docId: string, data: { student_name?: string }) =>
    patch(`/api/teacher/bulk-grade/documents/${docId}`, data),
  deleteBulkSession: (sessionId: string) => del(`/api/teacher/bulk-grade/sessions/${sessionId}`),

  classNotes: (classId: string, date?: string) =>
    get<ClassNote[]>(`/api/teacher/class-notes/${classId}${date ? `?date=${date}` : ''}`),
  saveClassNote: (classId: string, noteDate: string, content: string) =>
    put<{ id: string; updated: boolean }>(`/api/teacher/class-notes/${classId}`, { note_date: noteDate, content }),
  uploadClassFile: (classId: string, noteDate: string, filename: string, mimeType: string, fileData: string) =>
    post<ClassNoteFile>(`/api/teacher/class-notes/${classId}/files`, { note_date: noteDate, filename, mime_type: mimeType, file_data: fileData }),
  getClassFile: (fileId: string) =>
    get<{ id: string; filename: string; mime_type: string | null; file_data: string }>(`/api/teacher/class-note-files/${fileId}`),
  deleteClassFile: (fileId: string) =>
    del(`/api/teacher/class-note-files/${fileId}`),
  students: (grade: number, group: string) =>
    get<StudentStat[]>(`/api/teacher/students/${grade}/${group}`),
  classStats: (grade: number, group: string) =>
    get<ClassStats>(`/api/teacher/class-stats?grade=${grade}&group=${encodeURIComponent(group)}`),
  studentPrompts: (studentId: string) =>
    get<StudentPromptsResponse>(`/api/teacher/student/${studentId}/prompts`),
  pedagogy: (params?: { grade?: number; group?: string; days?: number }) =>
    get<PedagogyData>(`/api/teacher/pedagogy${toQuery(params as Record<string, unknown>)}`),
  refreshPedagogy: (params?: { grade?: number; group?: string; days?: number }) =>
    post<{ ok: boolean; prompt_count: number; message?: string }>(
      `/api/teacher/pedagogy/refresh${toQuery(params as Record<string, unknown>)}`,
      {}
    ),
};

// Admin endpoints
export const admin = {
  users: (role?: string) => get<AdminUser[]>(`/api/admin/users${role ? `?role=${role}` : ''}`),
  createUser: (data: CreateUserData) => post<{ id: string }>('/api/admin/users', data),
  updateUser: (id: string, data: Partial<{ is_active: boolean; password: string }>) =>
    patch(`/api/admin/users/${id}`, data),
  inviteCodes: () => get<InviteCode[]>('/api/admin/invite-codes'),
  createInviteCodes: (data: CreateCodesData) =>
    post<{ codes: string[] }>('/api/admin/invite-codes', data),
  analytics: (days?: number) =>
    get<AdminAnalytics>(`/api/admin/analytics${days ? `?days=${days}` : ''}`),
  ragStatus: () => get<RagStatus[]>('/api/admin/rag-status'),
  teacherStats: () => get<TeacherStat[]>('/api/admin/teacher-stats'),
  classes: () => get<AdminClass[]>('/api/admin/classes'),
  assignClass: (data: AssignClassData) => post<{ id: string }>('/api/admin/classes', data),
  removeClass: (id: string) => del<{ ok: boolean }>(`/api/admin/classes/${id}`),
  setSchedule: (id: string, data: { day_of_week: number; start_time: string; end_time: string }) =>
    patch(`/api/admin/classes/${id}/schedule`, data),
};

function toQuery(params?: Record<string, unknown>): string {
  if (!params) return '';
  const q = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
    .join('&');
  return q ? `?${q}` : '';
}

// Types
export type AgentName = 'explica' | 'resumia' | 'destaca' | 'planifica' | 'busca';

export interface ApiUser {
  id: string;
  email: string;
  nombre: string;
  apellido: string;
  role: 'estudiante' | 'docente' | 'admin';
  grade?: number;
  groupName?: string;
  schoolId: string;
  schoolName: string;
}

export interface RegisterData {
  code: string;
  email: string;
  password: string;
  nombre: string;
  apellido: string;
}

export interface AgentOptions {
  subject?: string;
  topic?: string;
  tipo?: string;
  sesiones?: number;
}

export interface AgentResponse {
  respuesta: string;
  fuentes?: Array<{ libro: string; materia: string; pagina: number | null }>;
  fuente?: { libro: string; materia: string; pagina: number | null } | null;
  conceptosMaestro?: string[];
  promptsUsedToday: number;
  dailyLimit: number;
  tokensUsed?: number;
}

export interface LimitsResponse {
  dailyLimit: number;
  buscaDailyLimit: number;
  promptsUsedToday: number;
  buscaUsedToday: number;
  isEnabled: boolean;
}

export interface PromptLog {
  id: string;
  agent: string;
  subject: string | null;
  prompt: string;
  response_preview: string;
  created_at: number;
}

export interface ClassRow {
  id: string;
  grade: number;
  group_name: string;
  subject: string;
  student_count: number;
  is_active: number;
  day_of_week?: number | null;
  start_time?: string | null;
  end_time?: string | null;
  prompts_week?: number;
  active_week?: number;
}

export interface MonitorParams {
  grade?: number;
  group?: string;
  agent?: string;
  limit?: number;
}

export interface MonitorRow {
  id: string;
  agent: string;
  subject: string;
  prompt: string;
  response_preview: string;
  created_at: number;
  nombre: string;
  apellido: string;
  grade: number;
  group_name: string;
}

export interface TrendsData {
  agentStats: Array<{ agent: string; count: number }>;
  subjectStats: Array<{ subject: string; count: number }>;
  subjectStatsNormalized: Array<{ subject: string; count: number }>;
  subjectStatsByGrade: Array<{ grade: number; subject: string; count: number }>;
  hourlyUsage: Array<{ hour: string; count: number }>;
  dailyUsage: Array<{ day: string; count: number }>;
  keywords: Array<{ word: string; count: number }>;
  byGrade: Array<{ grade: number; count: number }>;
  unitStats: Array<{ unit_name: string; count: number }>;
}

// Counts (student_count, prompt_count, reask_count, reask_rate) are computed in code, never by AI.
// AI only provides misconception text, suggestion, and prescription.
export interface FrictionCluster {
  concept: string;
  subject_normalized: string | null;
  student_count: number;
  prompt_count: number;
  reask_count: number;
  reask_rate: number;        // 0–100
  severity: 'high' | 'medium' | 'low';
  misconception: string | null;
  suggestion: string | null;
  prescription: string | null;
}

export interface PedagogyData {
  at_risk: Array<{
    id: string;
    nombre: string;
    apellido: string;
    grade: number;
    group_name: string;
    reason: 'rephrase' | 'silent';
    concept?: string;
    subject?: string;
    rephrase_count?: number;
    last_seen?: number;
  }>;
  coverage_gaps: Array<{
    grade: number;
    group_name: string;
    subject: string;
  }>;
  friction_clusters: FrictionCluster[];
  monday_opener: string | null;
  analysis_age_hours: number | null;
  analysis_pending: boolean;
}

export interface PromptLimit {
  id: string;
  grade: number | null;
  group_name: string | null;
  daily_limit: number;
  busca_daily_limit: number;
  is_enabled: number;
}

export interface SetLimitsData {
  grade?: number;
  groupName?: string;
  dailyLimit: number;
  buscaDailyLimit: number;
  isEnabled: boolean;
}

export interface KeyConcept {
  id: string;
  grade: number;
  group_name: string | null;
  subject: string;
  concepts: string[];
}

export interface SetConceptsData {
  grade: number;
  groupName?: string;
  subject: string;
  concepts: string[];
}

export interface QuizQuestion {
  pregunta: string;
  opciones: string[];
  respuesta: string;
  explicacion: string;
}

export interface BookTocItem {
  id?: string;
  unit_name: string;
  page_number: number | null;
  book_title: string;
  item_order: number;
  /** 0 = discipline, 1 = unit, 2 = section, 3 = subsection. */
  depth?: number;
  discipline?: string | null;
}

/** A curriculum node: discipline > unit > section > subsection. */
export interface CurriculumNode {
  id: string;
  title: string;
  depth: number;
  pageStart: number | null;
  pageEnd: number | null;
  isExactScience: boolean;
  children: CurriculumNode[];
}

export interface CurriculumDiscipline {
  name: string | null;
  chunkCount: number;
  isExactScience: boolean;
  units: CurriculumNode[];
}

export interface CurriculumResponse {
  classId: string;
  grade: number;
  subject: string;
  subjectChunkCount: number;
  books: Array<{ title: string; disciplines: CurriculumDiscipline[] }>;
}

export interface BookContextResponse {
  chunkCount: number;
  books: string[];
  toc: BookTocItem[];
}

export type QuizLanguage = 'en' | 'es';

export interface QuizResponse {
  questions: QuizQuestion[];
  topic: string;
  grade: number;
  subject?: string;
  books?: string[];
  chunkCount?: number;
  language?: QuizLanguage;
}

export interface PublishQuizData {
  classId: string;
  questions: QuizQuestion[];
  /** Optional topic label for teacher preview only; stored title is always Quiz N. */
  topic?: string;
}

export interface PublishedQuizMeta {
  id: string;
  quiz_number: number;
  grade: number;
  group_name: string;
  subject: string;
}

export interface PublishedQuizListItem {
  id: string;
  grade: number;
  group_name: string;
  subject: string;
  title: string;
  quiz_number: number;
  created_at: number;
  attempt_count: number;
}

export interface TeacherQuizHistoryParams {
  grade?: number;
  group?: string;
  subject?: string;
  studentId?: string;
  quizId?: string;
}

export interface TeacherQuizHistoryQuiz {
  id: string;
  title: string;
  grade: number;
  group_name: string;
  subject: string;
  quiz_number: number;
  created_at: number;
  attempt_count: number;
}

export interface TeacherQuizHistoryAttempt {
  id: string;
  quiz_id: string;
  student_id: string;
  score: number;
  total: number;
  submitted_at: number;
  student_nombre: string;
  student_apellido: string;
  quiz_title: string;
  subject: string;
  grade: number;
  group_name: string;
  quiz_number: number;
}

export interface TeacherQuizHistoryResponse {
  quizzes: TeacherQuizHistoryQuiz[];
  attempts: TeacherQuizHistoryAttempt[];
}

export interface StudentQuizHistoryItem {
  id: string;
  title: string;
  grade: number;
  subject: string;
  quiz_number: number;
  score: number;
  total: number;
  submitted_at: number;
  teacher_nombre: string;
  teacher_apellido: string;
}

export type AssignmentType = 'comprehension' | 'qa';

/**
 * How a question is answered and graded.
 * - open / fill_blank: free text, graded by AI against the rubric.
 * - mcq: 4 options, exactly one correct.
 * - true_false: 2 options ("Verdadero"/"Falso").
 * mcq/true_false are graded by exact match, not by AI — see the backend's
 * `gradeSubmissionWithAI` split.
 */
export type QuestionType = 'open' | 'mcq' | 'true_false' | 'fill_blank';

/** Where a generated item came from, resolved from the chunk row server-side. */
export interface QuestionSource {
  chunkId: string;
  libro: string;
  materia: string;
  pagina: number | null;
  excerpt?: string;
}

export interface AssignmentQuestion {
  text: string;
  points?: number;
  type?: QuestionType;
  /** mcq: 4 options. true_false: ["Verdadero","Falso"]. Absent for open/fill_blank. */
  options?: string[];
  /**
   * Correct option (mcq/true_false) or expected text (fill_blank). The
   * student-facing GET withholds this until the assignment is submitted —
   * same rule quiz answers already follow — so it is absent before submitting
   * and present when reviewing an already-graded attempt.
   */
  answer?: string;
  fuentes?: QuestionSource[];
}

export interface GenerateAssignmentData {
  prompt: string;
  /** Fixes grade + subject, and is what makes the result book-grounded. */
  classId?: string;
  /** Curriculum unit to anchor retrieval to. */
  tocItemId?: string;
  subject?: string;
  grade?: number;
}

export interface GeneratedQuestion {
  text: string;
  points: number;
  type: QuestionType;
  options?: string[];
  answer?: string;
  fuentes?: QuestionSource[];
}

export interface GenerateAssignmentResult {
  assignmentType: AssignmentType;
  title: string;
  instructions: string;
  suggestedMaxScore: number;
  questions: GeneratedQuestion[];
  /** Every passage the generation drew on, for teacher verification. */
  fuentes: QuestionSource[];
  books: string[];
  unitId: string | null;
  unitName: string | null;
  discipline: string | null;
}

export interface ClassNoteFile {
  id: string;
  note_id: string;
  filename: string;
  mime_type: string | null;
  file_size: number | null;
  created_at: number;
}

export interface ClassNote {
  id: string;
  class_id: string;
  note_date: string;
  content: string;
  files: ClassNoteFile[];
  created_at: number;
  updated_at: number;
}

export interface CreateAssignmentData {
  classId: string;
  title?: string;
  instructions: string;
  dueAt?: number;
  assignmentType?: AssignmentType;
  questions?: AssignmentQuestion[];
  maxScore?: number;
}

export interface PublishedAssignmentMeta {
  id: string;
  grade: number;
  group_name: string;
  subject: string;
  assignment_number?: number;
}

export interface TeacherAssignmentListItem {
  id: string;
  grade: number;
  group_name: string;
  subject: string;
  title: string;
  instructions: string;
  due_at: number | null;
  created_at: number;
  assignment_type?: AssignmentType;
  max_score?: number;
  assignment_number?: number;
  submission_count: number;
  pending_count: number;
}

export interface AIGradeAssignmentResult {
  graded: number;
  results: Array<{ submissionId: string; ai_score: number; ai_feedback: string }>;
}

export interface AssignmentSubmissionsResponse {
  assignment: {
    id: string;
    title: string;
    subject: string;
    grade: number;
    group_name: string;
    instructions: string;
    assignment_type: AssignmentType;
    assignment_number?: number;
    questions: AssignmentQuestion[];
    max_score: number;
    rubric: string | null;
  };
  submissions: Array<{
    id: string;
    content: string;
    score: number | null;
    feedback: string | null;
    status: 'pending' | 'graded';
    submitted_at: number;
    graded_at: number | null;
    ai_score: number | null;
    ai_feedback: string | null;
    grading_method: 'manual' | 'ai' | null;
    released: number;
    nombre: string;
    apellido: string;
    student_id: string;
  }>;
}

export interface StudentWorkQuiz {
  id: string;
  title: string;
  grade: number;
  subject: string;
  quiz_number: number;
  created_at: number;
  teacher_nombre: string;
  teacher_apellido: string;
  score: number | null;
  total: number | null;
  submitted_at: number | null;
}

export interface StudentWorkAssignment {
  id: string;
  title: string;
  subject: string;
  grade: number;
  instructions: string;
  due_at: number | null;
  created_at: number;
  assignment_type?: AssignmentType;
  max_score?: number;
  assignment_number?: number;
  teacher_nombre: string;
  teacher_apellido: string;
  submission_id: string | null;
  status: string | null;
  score: number | null;
  submitted_at: number | null;
}

export interface ScheduleClassRow extends ClassRow {
  teacher_nombre?: string;
  teacher_apellido?: string;
}

export interface StudentWork {
  quizzes: StudentWorkQuiz[];
  assignments: StudentWorkAssignment[];
}

export interface StudentQuizDetail {
  id: string;
  title: string;
  grade: number;
  subject: string;
  quiz_number: number;
  questions: Array<{
    pregunta: string;
    opciones: string[];
    respuesta?: string;
    explicacion?: string;
    student_answer?: string;
  }>;
  attempt: { score: number; total: number; submitted_at: number; answers?: string[] } | null;
}

export interface QuizSubmitResult {
  score: number;
  total: number;
  percent: number;
}

/**
 * Response to submitting an assignment.
 *
 * `score`/`feedback` are only populated when the teacher enabled auto-release;
 * otherwise the AI's draft is held for review and `grade_pending` is true.
 */
export interface AssignmentSubmitResult {
  id: string;
  status: 'pending' | 'graded';
  released: boolean;
  score: number | null;
  feedback: string | null;
  grade_pending: boolean;
}

export interface StudentAssignmentDetail {
  id: string;
  title: string;
  subject: string;
  grade: number;
  instructions: string;
  due_at: number | null;
  created_at: number;
  assignment_type: AssignmentType;
  questions: AssignmentQuestion[];
  max_score: number;
  teacher_nombre: string;
  teacher_apellido: string;
  submission_id: string | null;
  content: string | null;
  status: string | null;
  score: number | null;
  feedback: string | null;
  submitted_at: number | null;
  grade_pending?: boolean;
}

export interface StudentStat {
  id: string;
  nombre: string;
  apellido: string;
  prompts_today: number;
  last_activity: number | null;
}

export interface AdminUser {
  id: string;
  email: string;
  nombre: string;
  apellido: string;
  role: string;
  grade: number | null;
  group_name: string | null;
  is_active: number;
  created_at: number;
  last_login: number | null;
}

export interface CreateUserData {
  email: string;
  password: string;
  nombre: string;
  apellido: string;
  role: string;
  grade?: number;
  group_name?: string;
}

export interface InviteCode {
  code: string;
  role: string;
  grade: number | null;
  group_name: string | null;
  used_by: string | null;
  used_at: number | null;
  expires_at: number;
  created_by_name: string;
}

export interface CreateCodesData {
  role: string;
  grade?: number;
  group_name?: string;
  count?: number;
  daysValid?: number;
}

export interface AdminAnalytics {
  totals: {
    total_students: number;
    total_teachers: number;
    total_prompts: number;
    active_users: number;
  };
  byGrade: Array<{ grade: number; prompts: number; active_students: number }>;
  byAgent: Array<{ agent: string; count: number }>;
  topGroups: Array<{ grade: number; group_name: string; prompts: number; active_students: number }>;
  ragStatus: Array<{ grade: number; chunks: number; subjects: number }>;
  days: number;
}

export interface RagStatus {
  grade: number;
  subject: string;
  book_title: string;
  chunk_count: number;
}

export interface TocItem {
  id?: string;
  unit_name: string;
  page_number: number | null;
  book_title: string;
  subject?: string;
  item_order: number;
  /** 0 = discipline, 1 = unit, 2 = section, 3 = subsection. */
  depth?: number;
  /** Academic discipline within the campo formativo (e.g. Matemáticas). */
  discipline?: string | null;
  parent_id?: string | null;
}

export interface BookInfo {
  book_title: string;
  file_name: string;
  subject: string;
  unit_count: number;
  max_page: number | null;
}

export interface StudentStats {
  totalPrompts: number;
  sessions: number;
  streak: number;
  subjects: Array<{ subject: string; count: number }>;
}

export interface TeacherDashboard {
  classCount: number;
  studentCount: number;
  promptsToday: number;
  activeToday: number;
}

export interface ClassActivity {
  recentPrompts: Array<{
    id: string;
    agent: string;
    subject: string | null;
    prompt: string;
    created_at: number;
    nombre: string;
    apellido: string;
  }>;
  agentUsage: Array<{ agent: string; count: number }>;
  topSubjects: Array<{ subject: string; count: number }>;
}

export interface TeacherStat {
  id: string;
  nombre: string;
  apellido: string;
  class_count: number;
  student_count: number;
  prompts_30d: number;
  active_students_30d: number;
}

export interface StudentDetailResponse {
  id: string;
  nombre: string;
  apellido: string;
  grade: number;
  group_name: string;
  promptsToday: number;
  totalPrompts: number;
  sessions: number;
  subjects: Array<{ subject: string; count: number }>;
}

export interface ClassStats {
  totalStudents: number;
  activeToday: number;
  promptsToday: number;
}

export interface StudentPrompt {
  id: string;
  agent: string;
  subject: string | null;
  prompt: string;
  response_preview: string | null;
  created_at: number;
}

export interface StudentPromptsResponse {
  student: {
    id: string;
    nombre: string;
    apellido: string;
    grade: number;
    group_name: string;
  };
  prompts: StudentPrompt[];
}

export interface AdminClass {
  id: string;
  grade: number;
  group_name: string;
  subject: string;
  is_active: number;
  teacher_id: string;
  teacher_nombre: string;
  teacher_apellido: string;
  student_count: number;
  day_of_week?: number | null;
  start_time?: string | null;
  end_time?: string | null;
}

export interface AssignClassData {
  teacher_id: string;
  grade: number;
  group_name: string;
  subject: string;
}

// ── Bulk grading types ────────────────────────────────────────────────────────

export interface BulkGradeSession {
  id: string;
  assignment_id: string | null;
  title: string;
  rubric: string;
  max_score: number;
  status: 'pending' | 'processing' | 'completed' | 'error';
  total_docs: number;
  graded_docs: number;
  created_at: number;
  completed_at: number | null;
  assignment_title?: string | null;
  subject?: string | null;
  grade?: number | null;
  group_name?: string | null;
}

export interface BulkGradeDocumentResult {
  id: string;
  filename: string;
  student_name: string | null;
  ai_score: number | null;
  ai_feedback: string | null;
  per_question_scores: QuestionScore[] | null;
  percentage: number | null;
  status: 'pending' | 'grading' | 'graded' | 'error';
  error_message: string | null;
  graded_at: number | null;
  created_at: number;
  /** Set when Vision LLM reported MEDIA or BAJA confidence on handwriting transcription. */
  low_confidence?: boolean;
}

export interface QuestionScore {
  question: string;
  score: number;
  maxPoints: number;
  feedback: string;
}

export interface BulkGradeSessionDetail {
  session: BulkGradeSession & {
    assignment_instructions?: string;
    assignment_type?: string;
    questions?: string;
  };
  documents: BulkGradeDocumentResult[];
}

export interface CreateBulkSessionData {
  title: string;
  rubric: string;
  maxScore?: number;
  assignmentId?: string | null;
}

export interface BulkDocumentUpload {
  filename: string;
  mime_type: string;
  file_data: string; // base64
  student_name?: string;
}

export interface BulkUploadResult {
  uploaded: Array<{
    id: string;
    filename: string;
    status: string;
    error?: string;
  }>;
  total_docs: number;
  gradable_docs: number;
}

export interface BulkGradeResult {
  ok: boolean;
  graded: number;
  errors: number;
  total: number;
  results: Array<{ docId: string; score: number; status: string }>;
}
