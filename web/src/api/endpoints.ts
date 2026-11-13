// Endpoint wrappers and response types for the backend API (first ported from the Expo app on main).
// Keep shapes in sync with the route handlers in backend/src/routes.
import { del, get, patch, post, put } from './client';
import { ApiError } from './errors';
import { withUsageAttempt } from '@/lib/featureUsage';
import type { FeatureUsageReport, UsageFeature } from '@shared/featureUsage';
import type { GradeStatusResponse, MassGradingProgress, QueuedResponse } from '@shared/grading/api';
import type { GradingMethod, GradingState, SubmissionStatus } from '@shared/grading/gradingState';
import type { RubricPlan } from '@shared/grading/rubricContract';
import type { QuizQuestion } from '@shared/assessments/quizQuestions';
import type { AssessmentDraft, DraftContent, DraftKind, DraftListResponse } from '@shared/assessments/draftContract';
import type { AssistantRequest, AssistantTurnResponse, AssistantTurnsResponse } from '@shared/assistant/contract';
import type { LessonPlan, LessonPlanListResponse, LessonPlanRequest, LessonPlanUpdate } from '@shared/lessons/lessonPlanContract';
import type { UploadUserFileRequest, UserFile, UserFileDetail, UserFileList } from '@shared/files/contract';
import type { StudentAssistantRequest, StudentAssistantTurnResponse, StudentAssistantTurnsResponse } from '@shared/assistant/studentContract';
import type { StudyAttemptRequest, StudyCreateRequest, StudyCreateResponse, StudyItem, StudyListResponse, StudyUpdate } from '@shared/study/studyContract';

export type { UploadUserFileRequest, UserFile, UserFileDetail, UserFileErrorCode, UserFileList, UserFileStatus } from '@shared/files/contract';
export type { GradeStatusResponse, GradeStatusSubmission, MassGradingPaper, MassGradingProgress, MassGradingStudent } from '@shared/grading/api';
export type { GradingMethod, GradingState, PaperStatus, SubmissionStatus } from '@shared/grading/gradingState';

const massGrading = (assignmentId: string, path = '') => `/api/teacher/mass-grading/${encodeURIComponent(assignmentId)}${path}`;
const massPaper = (paperId: string, path = '') => `/api/teacher/mass-grading/papers/${encodeURIComponent(paperId)}${path}`;
const teacherFile = (id: string) => `/api/teacher/files/${encodeURIComponent(id)}`;
const studyPath = (id: string, path = '') => `/api/student/study/${encodeURIComponent(id)}${path}`;

// Auth endpoints
export const auth = {
  login: (email: string, password: string) =>
    post<{ token: string; user: ApiUser }>('/api/auth/login', { email, password }),
  register: (data: RegisterData) =>
    post<{ token: string; user: ApiUser }>('/api/auth/register', data),
  me: () => get<ApiUser>('/api/auth/me'),
  changePassword: (currentPassword: string, newPassword: string) =>
    post('/api/auth/change-password', { currentPassword, newPassword }),
  logout: () => post('/api/auth/logout', {}),
};

// Student endpoints
export const student = {
  agent: (agent: AgentName, prompt: string, opts?: AgentOptions & { sectionId?: string }) =>
    post<AgentResponse>('/api/student/agent', { agent, prompt, ...opts }),
  limits: () => get<LimitsResponse>('/api/student/limits'),
  stats: () => get<StudentStats>('/api/student/stats'),
  history: () => get<PromptLog[]>('/api/student/history'),
  toc: (subject: string) =>
    get<TocItem[]>(`/api/student/toc/${encodeURIComponent(subject)}`),
  tocByClass: (subject: string) =>
    get<TocItem[]>(`/api/student/toc-class/${encodeURIComponent(subject)}`),
  textbookSection: (id: string) =>
    get<TextbookSection>(`/api/student/textbook-sections/${encodeURIComponent(id)}`),
  books: () => get<BookInfo[]>('/api/student/books'),
  tocByBook: (bookTitle: string) =>
    get<TocItem[]>(`/api/student/toc-book/${encodeURIComponent(bookTitle)}`),
  bookPage: (bookTitle: string, page: number) =>
    get<BookPage>(`/api/student/book-page?book=${encodeURIComponent(bookTitle)}&page=${page}`),
  work: () => get<StudentWork>('/api/student/work'),
  quizHistory: (subject?: string) =>
    get<StudentQuizHistoryItem[]>(
      `/api/student/quiz-history${subject ? `?subject=${encodeURIComponent(subject)}` : ''}`,
    ),
  schedule: () => get<ScheduleClassRow[]>('/api/student/schedule'),
  classNotes: (date?: string) => get<ClassNote[]>(`/api/student/class-notes${date ? `?date=${encodeURIComponent(date)}` : ''}`),
  classNoteFile: (fileId: string) => get<{ filename: string; mime_type: string | null; file_data: string }>(`/api/student/class-note-files/${encodeURIComponent(fileId)}`),
  quiz: (id: string) => get<StudentQuizDetail>(`/api/student/quizzes/${id}`),
  submitQuiz: (id: string, answers: string[]) =>
    post<QuizSubmitResult>(`/api/student/quizzes/${id}/submit`, { answers }),
  assignment: (id: string) => get<StudentAssignmentDetail>(`/api/student/assignments/${id}`),
  submitFile: (id: string, file: { filename: string; file_data: string }, content: string) => post(`/api/student/assignments/${id}/submit-file`, { file, content }),
  submissionPreview: (id: string) => get<SubmissionFile & { preview_text?: string }>(`/api/student/submissions/${encodeURIComponent(id)}/preview`),
  submissionFile: (id: string) => get<SubmissionFile>(`/api/student/submissions/${id}/file`),
  submitAssignment: (id: string, data: { content?: string; answers?: string[] }) =>
    post<AssignmentSubmitResult>(`/api/student/assignments/${id}/submit`, data),
  // Mi estudio: the student's private practice quizzes, flashcards and study plans.
  studyItems: (params?: { subject?: string }) =>
    get<StudyListResponse>(`/api/student/study${toQuery(params as Record<string, unknown>)}`),
  studyItem: (id: string) => get<StudyItem>(studyPath(id)),
  /** Generates an item with AI; it uses one prompt of the daily quota. */
  createStudyItem: (body: StudyCreateRequest) => post<StudyCreateResponse>('/api/student/study', body),
  updateStudyItem: (id: string, body: StudyUpdate) => put<StudyItem>(studyPath(id), body),
  studyAttempt: (id: string, body: StudyAttemptRequest) => post<StudyItem>(studyPath(id, '/attempt'), body),
  deleteStudyItem: (id: string) => del(studyPath(id)),
  /** Runs one student assistant message. 202 means it is still working: poll assistantTurn. */
  assistant: (body: StudentAssistantRequest) => post<StudentAssistantTurnResponse>('/api/student/assistant', body),
  assistantTurn: (id: string) => get<StudentAssistantTurnResponse>(`/api/student/assistant/turns/${encodeURIComponent(id)}`),
  assistantTurns: (chatId: string) => get<StudentAssistantTurnsResponse>(`/api/student/assistant/turns?chatId=${encodeURIComponent(chatId)}`),
  retryAssistantTurn: (id: string) => post<StudentAssistantTurnResponse>(`/api/student/assistant/turns/${encodeURIComponent(id)}/retry`, {}),
  /** A photo or PDF for the assistant. The text is read before this returns; each new file uses one prompt. */
  uploadFile: (body: UploadUserFileRequest) => post<UserFile>('/api/student/files', body),
  files: () => get<UserFileList>('/api/student/files'),
  deleteFile: (id: string) => del(`/api/student/files/${encodeURIComponent(id)}`),
};

// Teacher endpoints
export const teacher = {
  agent: (agent: AgentName, prompt: string, opts?: AgentOptions & { classId?: string }) =>
    post<AgentResponse>('/api/teacher/agent', { agent, prompt, ...opts }),
  uploadRubric: (file: { filename: string; file_data: string }) =>
    post<{ filename: string; text: string; lowConfidence?: boolean }>('/api/teacher/assignments/rubric', { file }),
  submissionPreview: (id: string) =>
    get<SubmissionFile & { preview_text?: string }>(`/api/teacher/submissions/${encodeURIComponent(id)}/preview`),
  submissionFile: (id: string) => get<SubmissionFile>(`/api/teacher/submissions/${id}/file`),
  classes: () => get<ClassRow[]>('/api/teacher/classes'),
  classById: (id: string) => get<ClassRow>(`/api/teacher/classes/${id}`),
  monitorPage: async (params: MonitorParams) => {
    const result = await get<unknown>(`/api/teacher/monitor${toQuery({ ...params, paged: true })}`);
    // Older servers return an array and cannot guarantee the requested pagination.
    if (!result || typeof result !== 'object' || !('items' in result) || !Array.isArray(result.items)
      || !('nextCursor' in result) || (result.nextCursor !== null && typeof result.nextCursor !== 'string')) {
      throw new ApiError('Invalid monitor response', 502, { errorCode: 'monitor_response_invalid' });
    }
    return result as { items: MonitorRow[]; nextCursor: string | null };
  },
  allClassStats: () => get<Array<ClassStats & { grade: number; group_name: string }>>('/api/teacher/class-stats-all'),
  monitor: (params?: MonitorParams) =>
    get<MonitorRow[]>(`/api/teacher/monitor${toQuery(params as Record<string, unknown>)}`),
  classActivity: (grade: number, group: string) =>
    get<ClassActivity>(`/api/teacher/class-activity?grade=${grade}&group=${encodeURIComponent(group)}`),
  studentDetail: (studentId: string) =>
    get<StudentDetailResponse>(`/api/teacher/student/${studentId}`),
  trends: (params?: { grade?: number; group?: string; days?: number; from?: number; to?: number }) =>
    get<TrendsData>(`/api/teacher/trends${toQuery(params)}`),
  concepts: () => get<KeyConcept[]>('/api/teacher/concepts'),
  setConcepts: (data: SetConceptsData) => put('/api/teacher/concepts', data),
  curriculum: (classId: string) =>
    get<CurriculumResponse>(`/api/teacher/curriculum?classId=${encodeURIComponent(classId)}`),
  /** Generates questions for one of the teacher's classes; the class sets the grade and subject. */
  /** `fileIds` grounds the quiz on the teacher's own files instead of the textbook. */
  quiz: (body: { classId: string; topic: string; questions?: number; language?: QuizLanguage; fileIds?: string[] }) =>
    withUsageAttempt('assessment_creation', () => post<QuizResponse>('/api/teacher/quiz', body)),
  quizHistory: (params?: TeacherQuizHistoryParams) =>
    get<TeacherQuizHistoryResponse>(`/api/teacher/quiz-history${toQuery(params as Record<string, unknown>)}`),
  /** `draftId` marks that draft published in the same request; publishing it twice fails with draft_published. */
  publishQuiz: (classId: string, questions: QuizQuestion[], draftId?: string) =>
    withUsageAttempt('assessment_creation', () => post<{ id: string; title: string }>('/api/teacher/quizzes/publish', { classId, questions, ...(draftId ? { draftId } : {}) })),
  drafts: (params?: { status?: 'draft' | 'published'; kind?: DraftKind; classId?: string }) =>
    get<DraftListResponse>(`/api/teacher/drafts${toQuery(params as Record<string, unknown>)}`),
  draft: (id: string) => get<AssessmentDraft>(`/api/teacher/drafts/${encodeURIComponent(id)}`),
  createDraft: (body: { classId: string; kind: DraftKind; content: DraftContent }) => post<AssessmentDraft>('/api/teacher/drafts', body),
  /** Fails with draft_changed when `revision` is stale, and draft_published once the draft is published. */
  updateDraft: (id: string, body: { revision: number; content: DraftContent; classId?: string }) =>
    put<AssessmentDraft>(`/api/teacher/drafts/${encodeURIComponent(id)}`, body),
  discardDraft: (id: string) => del(`/api/teacher/drafts/${encodeURIComponent(id)}`),
  lessons: (params?: { classId?: string }) =>
    get<LessonPlanListResponse>(`/api/teacher/lessons${toQuery(params as Record<string, unknown>)}`),
  lesson: (id: string) => get<LessonPlan>(`/api/teacher/lessons/${encodeURIComponent(id)}`),
  /** Generates a plan from the class textbook and saves it. */
  generateLesson: (body: LessonPlanRequest) => withUsageAttempt('lesson_plans', () => post<LessonPlan>('/api/teacher/lessons', body)),
  /** Fails with lesson_changed when `revision` is stale; the error body carries the saved plan. */
  updateLesson: (id: string, body: LessonPlanUpdate) => put<LessonPlan>(`/api/teacher/lessons/${encodeURIComponent(id)}`, body),
  deleteLesson: (id: string) => del(`/api/teacher/lessons/${encodeURIComponent(id)}`),
  /** Runs one assistant message. 202 means it is still working: poll assistantTurn. */
  assistant: (body: AssistantRequest) => withUsageAttempt('assistant', () => post<AssistantTurnResponse>('/api/teacher/assistant', body)),
  assistantTurn: (id: string) => get<AssistantTurnResponse>(`/api/teacher/assistant/turns/${encodeURIComponent(id)}`),
  assistantTurns: (chatId: string) => get<AssistantTurnsResponse>(`/api/teacher/assistant/turns?chatId=${encodeURIComponent(chatId)}`),
  retryAssistantTurn: (id: string) => post<AssistantTurnResponse>(`/api/teacher/assistant/turns/${encodeURIComponent(id)}/retry`, {}),
  deletePublishedQuiz: (id: string) => del(`/api/teacher/quizzes/${id}`),
  /** Deletes a student's attempt so they can take the quiz again. */
  deleteQuizAttempt: (id: string) => del(`/api/teacher/quiz-attempts/${id}`),
  generateAssignment: (data: GenerateAssignmentData) =>
    withUsageAttempt('assessment_creation', () => post<GenerateAssignmentResult>('/api/teacher/assignments/generate', data)),
  createAssignment: (data: CreateAssignmentData) =>
    withUsageAttempt('assessment_creation', () => post<PublishedAssignmentMeta>('/api/teacher/assignments', data)),
  assignments: () => get<TeacherAssignmentListItem[]>('/api/teacher/assignments'),
  assignmentSubmissions: (id: string) =>
    get<AssignmentSubmissionsResponse>(`/api/teacher/assignments/${id}/submissions`),
  /** Grades unreleased submissions with AI; pass submissionIds to grade only those. */
  aiGradeAssignment: (assignmentId: string, rubric: string, maxScore?: number, submissionIds?: string[]) =>
    post<AIGradeAssignmentResult>(`/api/teacher/assignments/${assignmentId}/ai-grade`, { rubric, maxScore, ...(submissionIds ? { submissionIds } : {}) }),
  assignmentCsv: (id: string) =>
    get<{ csv: string; filename: string }>(`/api/teacher/assignments/${id}/csv`),
  confirmSubmission: (id: string, data: { score: number; feedback: string; extraCredit?: number; rubricVersion?: number; manualOverride?: boolean }) =>
    withUsageAttempt('grade_release', () => post<{ ok: boolean; score: number; released: boolean }>(`/api/teacher/assignments/submissions/${id}/confirm`, data)),
  deletePublishedAssignment: (id: string) => del(`/api/teacher/assignments/${id}`),
  releaseSelected: (assignmentId: string, submissionIds: string[], rubricVersion: number) =>
    post<{ published: number }>(`/api/teacher/assignments/${encodeURIComponent(assignmentId)}/release-selected`, { submissionIds, rubricVersion }),
  interpretRubric: (source: string, maxScore: number) =>
    post<RubricPlan>('/api/teacher/assignments/rubric/interpret', { source, maxScore }),
  generateRubric: (instructions: string, maxScore: number, language: 'es' | 'en' = 'es') =>
    post<{ source: string }>('/api/teacher/assignments/rubric/generate', { instructions, maxScore, language }),

  // ── Mass grading ──────────────────────────────────────────────────────────
  massGradingProgress: (assignmentId: string) => get<MassGradingProgress>(massGrading(assignmentId)),
  /** Uploads one paper. The client id makes a repeated upload a no-op. */
  uploadPaper: (assignmentId: string, paper: { id: string; filename: string; file_data: string }) =>
    post<{ id: string }>(massGrading(assignmentId, '/files'), { id: paper.id, file: { filename: paper.filename, file_data: paper.file_data } }),
  retryMatching: (assignmentId: string) => post<QueuedResponse>(massGrading(assignmentId, '/retry'), {}),
  matchPaper: (paperId: string, studentId: string) => post(massPaper(paperId, '/match'), { studentId }),
  unmatchPaper: (paperId: string) => post(massPaper(paperId, '/unmatch'), {}),
  removePaper: (paperId: string) => del(massPaper(paperId)),
  gradeStatus: (assignmentId: string) => get<GradeStatusResponse>(massGrading(assignmentId, '/grade-status')),
  retryGrading: (assignmentId: string, submissionId?: string) =>
    post<QueuedResponse>(massGrading(assignmentId, '/retry-grading'), { submissionId }),
  regradePaper: (assignmentId: string, submissionId: string, guidance: string) =>
    post<QueuedResponse>(massGrading(assignmentId, `/papers/${encodeURIComponent(submissionId)}/regrade`), { guidance }),

  // ── Private chat files ────────────────────────────────────────────────────
  /** Uploads and extracts one file. Repeating the client id, or the same bytes, returns the existing file. */
  uploadFile: (data: UploadUserFileRequest) => withUsageAttempt('teacher_files', () => post<UserFile>('/api/teacher/files', data)),
  files: () => get<UserFileList>('/api/teacher/files'),
  /** Metadata plus a short preview. The full text never leaves the server. */
  file: (id: string) => get<UserFileDetail>(teacherFile(id)),
  deleteFile: (id: string) => del<{ ok: true }>(teacherFile(id)),

  // ── Bulk grading ──────────────────────────────────────────────────────────
  classNotes: (classId: string, date?: string) =>
    get<ClassNote[]>(`/api/teacher/class-notes/${classId}${date ? `?date=${date}` : ''}`),
  saveClassNote: (classId: string, noteDate: string, content: string) =>
    put<{ id: string; updated: boolean }>(`/api/teacher/class-notes/${classId}`, { note_date: noteDate, content }),
  deleteClassFile: (fileId: string) =>
    del(`/api/teacher/class-note-files/${fileId}`),
  attachClassFile: (classId: string, data: { note_date: string; filename: string; mime_type: string; file_data: string }) =>
    post(`/api/teacher/class-notes/${encodeURIComponent(classId)}/files`, data),
  classFile: (fileId: string) =>
    get<{ filename: string; mime_type: string | null; file_data: string }>(`/api/teacher/class-note-files/${encodeURIComponent(fileId)}`),
  students: (grade: number, group: string) =>
    get<StudentStat[]>(`/api/teacher/students/${grade}/${group}`),
  classStats: (grade: number, group: string) =>
    get<ClassStats>(`/api/teacher/class-stats?grade=${grade}&group=${encodeURIComponent(group)}`),
  studentPrompts: (studentId: string) =>
    get<StudentPromptsResponse>(`/api/teacher/student/${studentId}/prompts`),
  pedagogy: (params?: { grade?: number; group?: string; days?: number }) =>
    get<PedagogyData>(`/api/teacher/pedagogy${toQuery(params as Record<string, unknown>)}`),
  refreshPedagogy: (params?: { grade?: number; group?: string; days?: number }) =>
    withUsageAttempt('teaching_analysis', () => post<{ ok: boolean; prompt_count: number; message?: string }>(
      `/api/teacher/pedagogy/refresh${toQuery(params as Record<string, unknown>)}`, {})),
};

// Admin endpoints
export const admin = {
  featureUsage: (days: number, feature?: UsageFeature) => get<FeatureUsageReport>(`/api/admin/feature-usage${toQuery({ days, feature })}`),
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
  createClass: (data: { teacher_id: string; grade: number; group_name: string; subject: string }) =>
    post<{ id: string }>('/api/admin/classes', data),
  setClassSchedule: (id: string, data: { day_of_week: number | null; start_time: string | null; end_time: string | null }) =>
    patch<{ ok: boolean }>(`/api/admin/classes/${id}/schedule`, data),
  limits: (params?: { grade?: number; group?: string }) =>
    get<PromptLimit[]>(`/api/admin/limits${toQuery(params)}`),
  setLimits: (data: SetLimitsData) => put('/api/admin/limits', data),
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
  chatId?: string;
  contextKey?: string;
  book?: string;
  subject?: string;
  topic?: string;
  tipo?: string;
  sesiones?: number;
  sectionId?: string;
  language?: 'en' | 'es';
  conversation?: Array<{ role: 'user' | 'assistant'; text: string }>;
}

/** `turnId` marks messages written by the assistant; its turn record says what was created. */
export type SavedChat = ChatSummary & {messages:Array<{role:'user'|'assistant';text:string;sources?:AgentResponse['fuentes'];turnId?:string}>};
export interface ChatSummary {
  id: string; title: string; subject: string; sectionId?: string; book?: string; classId?: string; topic?: string;
  agent: AgentName; contextKey?: string; updatedAt?: number;
}
export interface ChatPage {items:ChatSummary[];nextOffset:number|null}
export const chats = {
  list: async (offset=0):Promise<ChatPage> => {
    const result=await get<ChatPage|SavedChat[]>(`/api/chats?offset=${offset}`);
    return Array.isArray(result)?{items:result.map(({messages:_,...metadata})=>metadata),nextOffset:null}:result;
  },
  get: (id:string) => get<SavedChat>(`/api/chats/${encodeURIComponent(id)}`),
  byContext: async (key:string):Promise<ChatSummary|null> => {
    const result=await get<ChatSummary|null|[]>(`/api/chats/context?key=${encodeURIComponent(key)}`);
    return Array.isArray(result)?null:result;
  },
};

export interface AgentResponse {
  chat?: SavedChat;
  respuesta: string;
  fuentes?: Array<{ libro: string; materia: string; pagina: number | null }>;
  fuente?: { libro: string; materia: string; pagina: number | null } | null;
  conceptosMaestro?: string[];
  promptsUsedToday: number;
  dailyLimit: number;
  tokensUsed?: number;
  outOfScope?: boolean;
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
  classId?: string;
  grade?: number;
  group?: string;
  agent?: string;
  limit?: number;
  cursor?: string;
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

export type { QuizQuestion };
export type { AssessmentDraft, AssignmentDraftContent, DraftContent, DraftKind, QuizDraftContent } from '@shared/assessments/draftContract';
export type { LessonPlan, LessonPlanContent, LessonPlanSummary, LessonSection, LessonSectionKey } from '@shared/lessons/lessonPlanContract';
export type { AssistantAction, AssistantIntent, AssistantRequest, AssistantTurn, ResourceRef } from '@shared/assistant/contract';
export type { StudentAssistantAction, StudentAssistantRequest, StudentAssistantTurn, StudentIntent, StudentResourceRef } from '@shared/assistant/studentContract';
export type { Flashcard, PracticeQuestion, StudyAttempt, StudyContent, StudyItem, StudyItemSummary, StudyKind, StudyLink, StudyPlanDay, StudyTask } from '@shared/study/studyContract';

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

export type QuizLanguage = 'en' | 'es';

export interface QuizResponse {
  questions: QuizQuestion[];
  topic: string;
  grade: number;
  subject?: string;
  books?: string[];
  chunkCount?: number;
  language?: QuizLanguage;
  /** Only for a quiz grounded on files: every passage it drew on. */
  fuentes?: QuestionSource[];
  files?: Array<{ id: string; filename: string }>;
  truncated?: boolean;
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

export type AssignmentType = 'comprehension' | 'qa' | 'upload';

/**
 * How a question is answered and graded.
 * - open / short / fill_blank: free text, graded by AI against the rubric.
 * - mcq: 4 options, exactly one correct.
 * - true_false: 2 options ("Verdadero"/"Falso").
 * mcq/true_false are graded by exact match, not by AI — see the backend's
 * `gradeSubmissionWithAI` split.
 */
export type QuestionType = 'open' | 'short' | 'mcq' | 'true_false' | 'fill_blank';

/**
 * Where a generated item came from, resolved server-side. A textbook passage has a
 * `chunkId`; a passage from the teacher's own file has a `fileId`, and `libro` holds its filename.
 */
export interface QuestionSource {
  chunkId?: string;
  fileId?: string;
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
  /** Explicit question count requested by the teacher. */
  questionCount?: number;
  /** Question formats to distribute across the generated questions. */
  questionTypes?: QuestionType[];
  /** The teacher's own files to ground on instead of the textbook. Someone else's file is a 404. */
  fileIds?: string[];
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
  /** Only for an assignment grounded on files. */
  files?: Array<{ id: string; filename: string }>;
  /** True when a long file didn't fit and only the best matching passages were used. */
  truncated?: boolean;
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
  subject?: string;
  teacher_nombre?: string;
  teacher_apellido?: string;
  note_date: string;
  content: string;
  files: ClassNoteFile[];
  created_at: number;
  updated_at: number;
}

export interface CreateAssignmentData {
  /** Marks that draft published in the same request; publishing it twice fails with draft_published. */
  draftId?: string;
  rubricPlan?: import('./rubric').RubricPlan | null;
  unitId?: string;
  fuentes?: QuestionSource[];
  classId: string;
  title?: string;
  instructions: string;
  dueAt?: number;
  assignmentType?: AssignmentType;
  questions?: AssignmentQuestion[];
  maxScore?: number;
  /** Teacher's own grading criteria. Submissions are AI-graded against it as a draft. */
  rubric?: string;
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
    rubric_plan?: string | null;
    rubric_version?: number;
    due_at: number | null;
  };
  students: Array<{ id: string; nombre: string; apellido: string }>;
  submissions: Array<{
    filename?: string | null;
    mime_type?: string | null;
    size_bytes?: number | null;
    id: string;
    content: string;
    score: number | null;
    feedback: string | null;
    status: SubmissionStatus;
    submitted_at: number;
    graded_at: number | null;
    ai_score: number | null;
    ai_feedback: string | null;
    grading_method: GradingMethod | null;
    grading_error?: string | null;
    // Eligibility flags from the shared gradingState rules.
    state: GradingState;
    canRelease: boolean;
    canRegrade: boolean;
    canRetry: boolean;
    reviewRequired: boolean;
    /** Per-criterion AI results when graded with a confirmed rubric plan. */
    criteria_scores?: Array<{ id: string; label: string; maxPoints: number | null; score: number | null; explanation: string; evidence: string[] }> | null;
    /** Per-question AI results for question-and-answer work. */
    question_breakdown?: Array<{ question: string; score: number; maxPoints: number; feedback: string }> | null;
    grading_attempts?: number;
    grading_token?: string | null;
    extra_credit?: number;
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
 * AI scores remain drafts until explicit teacher review and release.
 * On submission `grade_pending` is true and student-visible score/feedback are null.
 */
export interface AssignmentSubmitResult {
  id: string;
  status: 'pending' | 'graded';
  released: boolean;
  score: number | null;
  feedback: string | null;
  grade_pending: boolean;
}

export interface SubmissionFile { filename: string; mime_type: string; file_data: string }
export interface StudentAssignmentDetail {
  file?: { filename: string; mime_type: string; size_bytes: number } | null;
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
  /** Latest prompt in the last 24 hours. */
  last_activity: number | null;
  /** Latest prompt ever; older backends don't send it. */
  last_seen?: number | null;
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
  /** Most recent question to the agent in this teacher's subjects (seconds), if any. */
  lastActive?: number | null;
  /** This teacher's assignments for the student's class, newest first. */
  assignments?: StudentAssignmentRow[];
  assignmentSummary?: StudentAssignmentSummary;
}

export interface StudentAssignmentRow {
  id: string;
  title: string;
  subject: string;
  due_at: number | null;
  max_score: number;
  submitted_at: number | null;
  late: boolean;
  status: 'missing' | 'not_submitted' | 'submitted' | 'graded';
  /** Released grade only. */
  score: number | null;
}

export interface StudentAssignmentSummary {
  assigned: number;
  submitted: number;
  late: number;
  missing: number;
  awaitingReview: number;
  graded: number;
  /** Mean released grade as a percentage, or null when nothing is graded yet. */
  average: number | null;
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

// ── Bulk grading types ────────────────────────────────────────────────────────

export interface BookPage {
  book: string;
  page: number;
  firstPage: number;
  lastPage: number;
  text: string;
}

export interface TextbookSection {
  section: {
    id: string;
    unit_name: string;
    subject: string;
    book_title: string;
    file_name: string;
    page_number: number;
    page_end: number;
  };
  totalPages: number;
  pages: Array<{ page: number; content: string }>;
}
