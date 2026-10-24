import type { AdminAnalytics, ApiUser, ClassStats, StudentStats } from '@/api';

/**
 * Demo data for local development without a backend (PUBLIC_API_MOCKS=1) and for tests.
 * Shapes mirror the real API; realistic Spanish content, no real people.
 */
export const DEMO_PASSWORD = 'arcadia123';

const school = { schoolId: 'sch-demo', schoolName: 'Secundaria Técnica No. 42 "Lázaro Cárdenas"' };

export const demoUsers: Record<string, ApiUser> = {
  'estudiante@demo.mx': {
    id: 'u-stu-1',
    email: 'estudiante@demo.mx',
    nombre: 'Valeria',
    apellido: 'Ortiz Ramírez',
    role: 'estudiante',
    grade: 7,
    groupName: 'B',
    ...school,
  },
  // Backend seed-compatible credentials. These aliases intentionally use the
  // same IDs as the demo pair so both accounts resolve to mock class c-1.
  'student0@test.com': {
    id: 'u-stu-1',
    email: 'student0@test.com',
    nombre: 'Valeria',
    apellido: 'Ortiz Ramírez',
    role: 'estudiante',
    grade: 7,
    groupName: 'B',
    ...school,
  },
  'estudiante.nuevo@demo.mx': {
    id: 'u-stu-2',
    email: 'estudiante.nuevo@demo.mx',
    nombre: 'Mateo',
    apellido: 'Guerrero Paz',
    role: 'estudiante',
    grade: 7,
    groupName: 'A',
    ...school,
  },
  'docente@demo.mx': {
    id: 'u-doc-1',
    email: 'docente@demo.mx',
    nombre: 'Guadalupe',
    apellido: 'Hernández Ríos',
    role: 'docente',
    ...school,
  },
  'teacher0@test.com': {
    id: 'u-doc-1',
    email: 'teacher0@test.com',
    nombre: 'Guadalupe',
    apellido: 'Hernández Ríos',
    role: 'docente',
    ...school,
  },
  'admin@demo.mx': {
    // Proposed flag (US-12): ArcadIA platform staff can review textbook requests.
    ...({ isPlatformStaff: true } as object),
    id: 'u-adm-1',
    email: 'admin@demo.mx',
    nombre: 'Ricardo',
    apellido: 'Salgado Mena',
    role: 'admin',
    ...school,
  },
};

/** Invite code accepted by the mock register endpoint. */
export const DEMO_INVITE_CODE = 'ARC-DEMO2026';

export const studentStats: StudentStats = {
  totalPrompts: 148,
  sessions: 23,
  streak: 4,
  subjects: [
    { subject: 'Saberes y pensamiento científico', count: 61 },
    { subject: 'Lenguajes', count: 44 },
    { subject: 'Ética, naturaleza y sociedades', count: 29 },
    { subject: 'De lo humano y lo comunitario', count: 14 },
  ],
};

export const classStats: Record<string, ClassStats> = {
  '7-B': { totalStudents: 28, activeToday: 17, promptsToday: 64 },
  '8-A': { totalStudents: 31, activeToday: 9, promptsToday: 22 },
};

export const adminAnalytics: AdminAnalytics = {
  totals: { total_students: 412, total_teachers: 23, total_prompts: 9_874, active_users: 268 },
  byGrade: [
    { grade: 6, prompts: 3_104, active_students: 91 },
    { grade: 7, prompts: 3_922, active_students: 102 },
    { grade: 8, prompts: 2_848, active_students: 75 },
  ],
  byAgent: [
    { agent: 'explica', count: 4_120 },
    { agent: 'resumia', count: 2_210 },
    { agent: 'busca', count: 1_870 },
    { agent: 'destaca', count: 1_004 },
    { agent: 'planifica', count: 670 },
  ],
  topGroups: [
    { grade: 7, group_name: 'B', prompts: 1_430, active_students: 26 },
    { grade: 6, group_name: 'A', prompts: 1_212, active_students: 29 },
    { grade: 8, group_name: 'C', prompts: 998, active_students: 22 },
  ],
  ragStatus: [
    { grade: 6, chunks: 3_599, subjects: 4 },
    { grade: 7, chunks: 3_339, subjects: 4 },
    { grade: 8, chunks: 3_143, subjects: 4 },
  ],
  days: 30,
};
