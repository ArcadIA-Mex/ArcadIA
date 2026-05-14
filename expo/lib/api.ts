import AsyncStorage from '@react-native-async-storage/async-storage';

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

async function request<T = unknown>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = await getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });

  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: 'Error de red' }));
    throw new ApiError(body.error ?? 'Error desconocido', res.status, body);
  }
  return res.json() as Promise<T>;
}

export class ApiError extends Error {
  constructor(message: string, public status: number, public body: unknown) {
    super(message);
  }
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
  quiz: (topic: string, grade: number, questions?: number) =>
    post<QuizResponse>('/api/teacher/quiz', { topic, grade, questions }),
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

export interface QuizResponse {
  questions: Array<{
    pregunta: string;
    opciones: string[];
    respuesta: string;
    explicacion: string;
  }>;
  topic: string;
  grade: number;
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
  unit_name: string;
  page_number: number | null;
  book_title: string;
  item_order: number;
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
