import { http, HttpResponse } from 'msw';
import type { AdminUser, CreateCodesData, CreateUserData, InviteCode, RagStatus, TeacherStat } from '@/api';
import { adminAnalytics } from '../data';
import { db } from '../db';
import { api, badRequest, isResponse, latency, newId, nowS, requireRole } from './util';

const day = 86_400;

export const adminHandlers = [
  http.get(api('/admin/analytics'), async ({ request }) => {
    const u = requireRole(request, 'admin');
    if (isResponse(u)) return u;
    await latency();
    const days = Number(new URL(request.url).searchParams.get('days') ?? 30);
    const f = days / 30;
    return HttpResponse.json({
      ...adminAnalytics,
      days,
      totals: { ...adminAnalytics.totals, total_prompts: Math.round(adminAnalytics.totals.total_prompts * f), active_users: Math.round(adminAnalytics.totals.active_users * Math.min(1, 0.6 + f / 3)) },
      byAgent: adminAnalytics.byAgent.map((a) => ({ ...a, count: Math.round(a.count * f) })),
      byGrade: adminAnalytics.byGrade.map((g) => ({ ...g, prompts: Math.round(g.prompts * f) })),
      topGroups: adminAnalytics.topGroups.map((g) => ({ ...g, prompts: Math.round(g.prompts * f) })),
    });
  }),

  http.get(api('/admin/teacher-stats'), ({ request }) => {
    const u = requireRole(request, 'admin');
    if (isResponse(u)) return u;
    const rows: TeacherStat[] = db.teachers.map((t, i) => {
      const cls = db.classes.filter((c) => c.teacher_ids.includes(t.id));
      return {
        id: t.id, nombre: t.nombre, apellido: t.apellido, class_count: cls.length,
        student_count: cls.reduce((s, c) => s + c.student_ids.length, 0), prompts_30d: [1840, 620, 0, 0][i] ?? 0, active_students_30d: [48, 19, 0, 0][i] ?? 0,
      };
    });
    return HttpResponse.json(rows);
  }),

  http.get(api('/admin/rag-status'), ({ request }) => {
    const u = requireRole(request, 'admin');
    if (isResponse(u)) return u;
    const rows: RagStatus[] = [
      { grade: 6, subject: 'Saberes y pensamiento científico', book_title: 'Saberes y pensamiento científico. Primer grado', chunk_count: 1204 },
      { grade: 7, subject: 'Saberes y pensamiento científico', book_title: 'Saberes y pensamiento científico. Segundo grado', chunk_count: 1188 },
      { grade: 7, subject: 'Lenguajes', book_title: 'Lenguajes. Segundo grado', chunk_count: 842 },
      { grade: 8, subject: 'Ética, naturaleza y sociedades', book_title: 'Ética, naturaleza y sociedades. Tercer grado', chunk_count: 0 },
    ];
    return HttpResponse.json(rows);
  }),

  http.get(api('/admin/users'), async ({ request }) => {
    const u = requireRole(request, 'admin');
    if (isResponse(u)) return u;
    await latency();
    const role = new URL(request.url).searchParams.get('role');
    const students: AdminUser[] = db.students.map((s) => ({
      id: s.id, email: s.email, nombre: s.nombre, apellido: s.apellido, role: 'estudiante', grade: s.grade, group_name: s.group_name,
      is_active: 1, created_at: nowS() - 60 * day, last_login: s.id === 'u-stu-1' ? nowS() - 600 : null,
    }));
    const teachers: AdminUser[] = db.teachers.map((t) => ({
      id: t.id, email: t.email, nombre: t.nombre, apellido: t.apellido, role: 'docente', grade: null, group_name: null,
      is_active: t.is_active, created_at: t.created_at, last_login: t.last_login,
    }));
    const all = [...teachers, ...students];
    return HttpResponse.json(role ? all.filter((x) => x.role === role) : all);
  }),

  http.post(api('/admin/users'), async ({ request }) => {
    const u = requireRole(request, 'admin');
    if (isResponse(u)) return u;
    const body = (await request.json()) as CreateUserData;
    if (!/^\S+@\S+\.\S+$/.test(body.email)) return badRequest('Correo inválido');
    if (body.password.length < 8) return badRequest('La contraseña debe tener al menos 8 caracteres');
    if ([...db.teachers, ...db.students].some((x) => x.email.toLowerCase() === body.email.toLowerCase())) return badRequest('Ya existe un usuario con ese correo');
    const id = newId('u');
    if (body.role === 'docente') {
      db.teachers.push({ id, nombre: body.nombre, apellido: body.apellido, email: body.email, is_active: 1, created_at: nowS(), last_login: null });
    } else {
      db.students.push({ id, nombre: body.nombre, apellido: body.apellido, email: body.email, grade: body.grade ?? 7, group_name: body.group_name ?? 'A' });
    }
    return HttpResponse.json({ id });
  }),

  http.patch(api('/admin/users/:id'), async ({ request, params }) => {
    const u = requireRole(request, 'admin');
    if (isResponse(u)) return u;
    const body = (await request.json()) as { is_active?: boolean; password?: string };
    const t = db.teachers.find((x) => x.id === params.id);
    if (t && body.is_active !== undefined) t.is_active = body.is_active ? 1 : 0;
    if (body.password !== undefined && body.password.length < 8) return badRequest('La contraseña debe tener al menos 8 caracteres');
    return HttpResponse.json({ ok: true });
  }),

  http.get(api('/admin/invite-codes'), ({ request }) => {
    const u = requireRole(request, 'admin');
    if (isResponse(u)) return u;
    return HttpResponse.json(db.invites as InviteCode[]);
  }),

  http.post(api('/admin/invite-codes'), async ({ request }) => {
    const u = requireRole(request, 'admin');
    if (isResponse(u)) return u;
    const body = (await request.json()) as CreateCodesData;
    const count = body.count ?? 1;
    if (count < 1 || count > 50) return badRequest('Puedes generar entre 1 y 50 códigos');
    const days = body.daysValid ?? 30;
    const codes = Array.from({ length: count }, () => `ARC-${Math.random().toString(36).slice(2, 10).toUpperCase()}`);
    for (const code of codes) {
      db.invites.unshift({
        code, role: body.role, grade: body.grade ?? null, group_name: body.group_name ?? null, used_by: null, used_at: null,
        expires_at: nowS() + days * day, created_by_name: `${u.nombre} ${u.apellido}`,
      });
    }
    return HttpResponse.json({ codes });
  }),

];
