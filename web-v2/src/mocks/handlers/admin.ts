import { http, HttpResponse } from 'msw';
import type { AdminUser, CreateCodesData, CreateUserData, InviteCode, RagStatus, TeacherStat } from '@/api';
import type { AiUsageRow, ClassInput, EnrolledStudent, ManagedClass } from '@/api/proposed';
import { adminAnalytics } from '../data';
import type { MockClass } from '../db';
import { db } from '../db';
import { consentFor } from '../pilot';
import { api, badRequest, isResponse, latency, newId, notFound, nowS, requireRole } from './util';

const day = 86_400;

function managed(c: MockClass): ManagedClass {
  return {
    id: c.id,
    grade: c.grade,
    group_name: c.group_name,
    subject: c.subject,
    is_active: c.is_active,
    teachers: c.teacher_ids.map((id) => {
      const t = db.teachers.find((x) => x.id === id);
      return { id, nombre: t?.nombre ?? '', apellido: t?.apellido ?? '' };
    }),
    textbook_id: c.textbook_id ?? null,
    student_count: c.student_ids.length,
    graded_work_count: db.submissions.filter((s) => db.assignments.some((a) => a.id === s.assignment_id && a.class_id === c.id) && s.review.status === 'released').length,
    day_of_week: c.day_of_week,
    start_time: c.start_time,
    end_time: c.end_time,
  };
}

const enrolled = (s: (typeof db.students)[number]): EnrolledStudent => ({
  id: s.id, nombre: s.nombre, apellido: s.apellido, email: s.email, grade: s.grade, group_name: s.group_name,
});

function validateClass(body: Partial<ClassInput>): string | null {
  if (body.grade !== undefined && ![6, 7, 8, 10, 11, 12].includes(body.grade)) return 'Grado inválido';
  if (body.group_name !== undefined && !/^[A-Z0-9]{1,3}$/i.test(body.group_name.trim())) return 'El grupo debe ser una letra o número (ej. A)';
  if (body.subject !== undefined && !body.subject.trim()) return 'La materia es obligatoria';
  if (body.teacher_ids !== undefined && body.teacher_ids.some((id) => !db.teachers.some((t) => t.id === id))) return 'Docente no encontrado';
  if (body.textbook_id && !db.textbookRequests.some((r) => r.id === body.textbook_id && r.status === 'ready')) return 'Ese libro aún no está listo';
  return null;
}

function classLabel(c: MockClass) {
  const names: Record<number, string> = { 6: '1°', 7: '2°', 8: '3°', 10: '4°', 11: '5°', 12: '6°' };
  return `${names[c.grade] ?? c.grade} ${c.group_name} · ${c.subject}`;
}

function settingsBody() {
  const s = db.aiSettings;
  return {
    daily_cap: s.daily_cap,
    busca_daily_cap: s.busca_daily_cap,
    class_overrides: s.class_overrides.map((o) => ({ ...o, label: classLabel(db.classes.find((c) => c.id === o.class_id)!) })),
    resets_at_label: '00:00 (hora del centro de México)',
    updated_at: s.updated_at,
    updated_by_name: s.updated_by_name,
  };
}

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
      ...(() => {
        const c = consentFor(s.id);
        return { consent_status: c.status, consent_guardian_name: c.guardian_name, consent_updated_at: c.updated_at };
      })(),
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

  // ── Proposed: US-09 class manager ─────────────────────────────────────────
  http.get(api('/admin/managed-classes'), async ({ request }) => {
    const u = requireRole(request, 'admin');
    if (isResponse(u)) return u;
    await latency();
    return HttpResponse.json(db.classes.map(managed));
  }),

  http.post(api('/admin/managed-classes'), async ({ request }) => {
    const u = requireRole(request, 'admin');
    if (isResponse(u)) return u;
    const body = (await request.json()) as ClassInput;
    const err = validateClass(body);
    if (err) return badRequest(err);
    if (!body.teacher_ids.length) return badRequest('Asigna al menos un docente');
    const group = body.group_name.trim().toUpperCase();
    if (db.classes.some((c) => c.is_active && c.grade === body.grade && c.group_name === group && c.subject === body.subject.trim())) {
      return badRequest('Ya existe esa clase');
    }
    // Enroll the students already in that grade and group (existing school/grade/group model).
    const c: MockClass = {
      id: newId('c'), teacher_ids: body.teacher_ids, grade: body.grade, group_name: group, subject: body.subject.trim(), is_active: 1,
      day_of_week: null, start_time: null, end_time: null, textbook_id: body.textbook_id ?? null,
      student_ids: db.students.filter((s) => s.grade === body.grade && s.group_name === group).map((s) => s.id),
    };
    db.classes.push(c);
    return HttpResponse.json(managed(c));
  }),

  http.patch(api('/admin/managed-classes/:id'), async ({ request, params }) => {
    const u = requireRole(request, 'admin');
    if (isResponse(u)) return u;
    const c = db.classes.find((x) => x.id === params.id);
    if (!c) return notFound();
    const body = (await request.json()) as Partial<ClassInput>;
    const err = validateClass(body);
    if (err) return badRequest(err);
    if (body.teacher_ids && !body.teacher_ids.length) return badRequest('Asigna al menos un docente');
    if (body.grade !== undefined) c.grade = body.grade;
    if (body.group_name !== undefined) c.group_name = body.group_name.trim().toUpperCase();
    if (body.subject !== undefined) c.subject = body.subject.trim();
    if (body.teacher_ids) c.teacher_ids = body.teacher_ids;
    if (body.textbook_id !== undefined) c.textbook_id = body.textbook_id;
    return HttpResponse.json(managed(c));
  }),

  http.put(api('/admin/managed-classes/:id/schedule'), async ({ request, params }) => {
    const u = requireRole(request, 'admin');
    if (isResponse(u)) return u;
    const c = db.classes.find((x) => x.id === params.id);
    if (!c) return notFound();
    const body = (await request.json()) as { day_of_week?: number; start_time?: string; end_time?: string; clear?: boolean };
    if (body.clear) {
      c.day_of_week = null;
      c.start_time = null;
      c.end_time = null;
    } else {
      if (!body.start_time || !body.end_time || body.start_time >= body.end_time) return badRequest('La hora de fin debe ser después de la de inicio');
      c.day_of_week = body.day_of_week ?? 1;
      c.start_time = body.start_time;
      c.end_time = body.end_time;
    }
    return HttpResponse.json(managed(c));
  }),

  http.delete(api('/admin/managed-classes/:id'), ({ request, params }) => {
    const u = requireRole(request, 'admin');
    if (isResponse(u)) return u;
    const c = db.classes.find((x) => x.id === params.id);
    if (!c) return notFound();
    const hasWork = db.assignments.some((a) => a.class_id === c.id);
    if (hasWork) {
      c.is_active = 0;
      return HttpResponse.json({ archived: true });
    }
    db.classes = db.classes.filter((x) => x.id !== c.id);
    return HttpResponse.json({ archived: false });
  }),

  http.get(api('/admin/managed-classes/:id/students'), ({ request, params }) => {
    const u = requireRole(request, 'admin');
    if (isResponse(u)) return u;
    const c = db.classes.find((x) => x.id === params.id);
    if (!c) return notFound();
    return HttpResponse.json(db.students.filter((s) => c.student_ids.includes(s.id)).map(enrolled));
  }),

  http.post(api('/admin/managed-classes/:id/students'), async ({ request, params }) => {
    const u = requireRole(request, 'admin');
    if (isResponse(u)) return u;
    const c = db.classes.find((x) => x.id === params.id);
    if (!c) return notFound();
    const { student_ids } = (await request.json()) as { student_ids: string[] };
    const add = student_ids.filter((id) => !c.student_ids.includes(id));
    c.student_ids.push(...add);
    return HttpResponse.json({ enrolled: add.length });
  }),

  http.delete(api('/admin/managed-classes/:id/students/:studentId'), ({ request, params }) => {
    const u = requireRole(request, 'admin');
    if (isResponse(u)) return u;
    const c = db.classes.find((x) => x.id === params.id);
    if (!c) return notFound();
    c.student_ids = c.student_ids.filter((id) => id !== params.studentId);
    return HttpResponse.json({ ok: true });
  }),

  http.get(api('/admin/students/search'), ({ request }) => {
    const u = requireRole(request, 'admin');
    if (isResponse(u)) return u;
    const q = (new URL(request.url).searchParams.get('q') ?? '').toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
    const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
    return HttpResponse.json(q.length < 2 ? [] : db.students.filter((s) => norm(`${s.nombre} ${s.apellido} ${s.email}`).includes(q)).map(enrolled));
  }),

  // ── Proposed: US-08 prompt caps ───────────────────────────────────────────
  http.get(api('/admin/ai-settings'), ({ request }) => {
    const u = requireRole(request, 'admin');
    if (isResponse(u)) return u;
    return HttpResponse.json(settingsBody());
  }),

  http.put(api('/admin/ai-settings'), async ({ request }) => {
    const u = requireRole(request, 'admin');
    if (isResponse(u)) return u;
    const body = (await request.json()) as { daily_cap: number; busca_daily_cap: number; class_overrides: Array<{ class_id: string; daily_cap: number }> };
    const valid = (n: number) => Number.isInteger(n) && n >= 1 && n <= 200;
    if (!valid(body.daily_cap) || !valid(body.busca_daily_cap) || body.class_overrides.some((o) => !valid(o.daily_cap))) {
      return badRequest('Los límites deben ser números enteros entre 1 y 200');
    }
    db.aiSettings = { ...body, updated_at: nowS(), updated_by_name: `${u.nombre} ${u.apellido}` };
    return HttpResponse.json(settingsBody());
  }),

  http.get(api('/admin/ai-usage'), ({ request }) => {
    const u = requireRole(request, 'admin');
    if (isResponse(u)) return u;
    const used: Record<string, number> = { 'u-stu-1': 12, 's-2': 30, 's-3': 4, 's-4': 0, 's-5': 22, 's-6': 2, 's-7': 9 };
    const rows: AiUsageRow[] = db.students.map((s) => {
      const override = db.aiSettings.class_overrides.find((o) => db.classes.find((c) => c.id === o.class_id)?.student_ids.includes(s.id));
      return {
        student_id: s.id, nombre: s.nombre, apellido: s.apellido, grade: s.grade, group_name: s.group_name,
        used_today: used[s.id] ?? 0, cap: override?.daily_cap ?? db.aiSettings.daily_cap,
      };
    });
    return HttpResponse.json(rows.sort((a, b) => b.used_today / b.cap - a.used_today / a.cap));
  }),
];
