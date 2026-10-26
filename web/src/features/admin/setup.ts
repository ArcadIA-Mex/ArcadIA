import type { AdminClass, AdminUser, InviteCode, PromptLimit } from '@/api';

export interface SetupStep {
  key: 'teachers' | 'classes' | 'schedules' | 'students' | 'limits' | 'usage';
  done: boolean;
  to: string;
  es: { title: string; detail: string };
  en: { title: string; detail: string };
}

export interface SetupData {
  users: AdminUser[];
  classes: AdminClass[];
  codes: InviteCode[];
  limits: PromptLimit[];
  activeUsers: number;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The steps a school goes through before ArcadIA is in daily use, in order, each linked to the screen that finishes it. */
export function setupSteps({ users, classes, codes, limits, activeUsers }: SetupData, now = Date.now() / 1000): SetupStep[] {
  const active = users.filter((u) => u.is_active);
  const teachers = active.filter((u) => u.role === 'docente').length;
  const students = active.filter((u) => u.role === 'estudiante').length;
  const live = classes.filter((c) => c.is_active);
  const missingTime = live.filter((c) => c.day_of_week == null || !c.start_time);
  const unscheduled = missingTime.length;
  const openCodes = codes.filter((c) => !c.used_by && c.expires_at > now).length;
  const customLimits = limits.filter((l) => l.is_enabled).length;
  return [
    { key: 'teachers', done: teachers > 0, to: '/admin/usuarios',
      es: { title: 'Agrega a tus docentes', detail: teachers ? plural(teachers, 'docente activo', 'docentes activos') : 'Crea sus cuentas o genera códigos de docente.' },
      en: { title: 'Add your teachers', detail: teachers ? plural(teachers, 'active teacher', 'active teachers') : 'Create their accounts or generate teacher codes.' } },
    { key: 'classes', done: live.length > 0, to: '/admin/clases',
      es: { title: 'Asigna clases a cada docente', detail: live.length ? plural(live.length, 'clase asignada', 'clases asignadas') : 'Elige grado, grupo y materia para cada docente.' },
      en: { title: 'Assign classes to each teacher', detail: live.length ? plural(live.length, 'class assigned', 'classes assigned') : 'Pick a grade, group and subject for each teacher.' } },
    // Times are set on each class's page, so go straight to the first class still missing one.
    { key: 'schedules', done: live.length > 0 && unscheduled === 0, to: missingTime[0] ? `/admin/clases/${encodeURIComponent(missingTime[0].id)}` : '/admin/clases',
      es: { title: 'Define los horarios', detail: live.length === 0 ? 'Primero asigna clases.' : unscheduled ? plural(unscheduled, 'clase sin horario', 'clases sin horario') : 'Todas las clases tienen horario.' },
      en: { title: 'Set class times', detail: live.length === 0 ? 'Assign classes first.' : unscheduled ? plural(unscheduled, 'class without a time', 'classes without a time') : 'Every class has a time.' } },
    { key: 'students', done: students > 0, to: '/admin/usuarios',
      es: { title: 'Invita a tus estudiantes', detail: students ? `${plural(students, 'estudiante inscrito', 'estudiantes inscritos')} · ${plural(openCodes, 'código disponible', 'códigos disponibles')}` : openCodes ? `${plural(openCodes, 'código listo', 'códigos listos')} para repartir` : 'Genera códigos de invitación por grupo.' },
      en: { title: 'Invite your students', detail: students ? `${plural(students, 'student joined', 'students joined')} · ${plural(openCodes, 'code available', 'codes available')}` : openCodes ? `${plural(openCodes, 'code', 'codes')} ready to hand out` : 'Generate invite codes for each group.' } },
    { key: 'limits', done: customLimits > 0, to: '/admin/limites',
      es: { title: 'Ajusta los límites de IA', detail: customLimits ? plural(customLimits, 'límite configurado', 'límites configurados') : 'Decide cuántas preguntas diarias tiene cada grupo.' },
      en: { title: 'Set AI limits', detail: customLimits ? plural(customLimits, 'limit set', 'limits set') : 'Decide how many daily questions each group gets.' } },
    { key: 'usage', done: activeUsers > 0, to: '/admin/analitica',
      es: { title: 'Revisa el uso de tu escuela', detail: activeUsers ? `${plural(activeUsers, 'persona activa', 'personas activas')} en 30 días` : 'Aparecerá aquí cuando empiecen a usar ArcadIA.' },
      en: { title: 'Check how your school uses it', detail: activeUsers ? `${plural(activeUsers, 'active user', 'active users')} in 30 days` : 'Shows up once people start using ArcadIA.' } },
  ];
}
