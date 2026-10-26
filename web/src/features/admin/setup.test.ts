import type { AdminClass, AdminUser } from '@/api';
import { setupSteps } from './setup';

const user = (id: string, role: string, is_active = 1): AdminUser => ({ id, role, is_active, email: `${id}@x.mx`, nombre: id, apellido: '', grade: null, group_name: null, created_at: 0, last_login: null });
const cls = (id: string, day_of_week: number | null): AdminClass => ({ id, grade: 7, group_name: 'A', subject: 'Ciencias', is_active: 1, teacher_id: 't', teacher_nombre: 'T', teacher_apellido: '', student_count: 0, day_of_week, start_time: day_of_week == null ? null : '08:00', end_time: null });

it('starts with nothing done for an empty school', () => {
  const steps = setupSteps({ users: [], classes: [], codes: [], limits: [], activeUsers: 0 });
  expect(steps.map((s) => s.done)).toEqual([false, false, false, false, false, false]);
  expect(steps[2]!.es.detail).toBe('Primero asigna clases.');
});

it('tracks each step and counts what is left', () => {
  const steps = setupSteps({
    users: [user('t1', 'docente'), user('t2', 'docente', 0), user('s1', 'estudiante')],
    classes: [cls('c1', 1), cls('c2', null)],
    codes: [{ code: 'A', role: 'estudiante', grade: 7, group_name: 'A', used_by: null, used_at: null, expires_at: 2000, created_by_name: 'x' }],
    limits: [{ id: 'l', grade: 7, group_name: 'A', daily_limit: 20, busca_daily_limit: 5, is_enabled: 1 }],
    activeUsers: 1,
  }, 1000);
  expect(Object.fromEntries(steps.map((s) => [s.key, s.done]))).toEqual({ teachers: true, classes: true, schedules: false, students: true, limits: true, usage: true });
  expect(steps[0]!.es.detail).toBe('1 docente activo');
  expect(steps[2]!.es.detail).toBe('1 clase sin horario');
  expect(steps[2]!.to).toBe('/admin/clases/c2');
  expect(steps[3]!.es.detail).toBe('1 estudiante inscrito · 1 código disponible');
});
