import { http, HttpResponse } from 'msw';
import type {
  AssignmentQuestion,
  AssignmentSubmissionsResponse,
  ClassRow,
  CreateAssignmentData,
  GenerateAssignmentData,
  GenerateAssignmentResult,
  StudentStat,
  TeacherAssignmentListItem,
} from '@/api';
import type { ApproveData, AssignmentReview, RubricCriterion } from '@/api/proposed';
import { classStats } from '../data';
import { mockPrompts } from '../prompts';
import type { MockAssignment } from '../db';
import { db } from '../db';
import { AI_DRAFT_CAP, criteriaFor, draftGrade, parseAnswers } from './grading';
import { api, badRequest, forbidden, isResponse, latency, newId, notFound, nowS, requireRole } from './util';

const now = nowS();

function teacherClasses(teacherId: string) {
  return db.classes.filter((c) => c.teacher_ids.includes(teacherId) && c.is_active);
}

function ownAssignment(teacherId: string, id: string): MockAssignment | Response {
  const a = db.assignments.find((x) => x.id === id);
  if (!a) return notFound();
  if (a.teacher_id !== teacherId) return forbidden();
  return a;
}

function studentName(id: string) {
  const s = db.students.find((x) => x.id === id);
  return { nombre: s?.nombre ?? '', apellido: s?.apellido ?? '' };
}

function toClassRow(c: (typeof db.classes)[number]): ClassRow {
  return { ...c, student_count: c.student_ids.length };
}

function submissionsResponse(a: MockAssignment): AssignmentSubmissionsResponse {
  const cls = db.classes.find((c) => c.id === a.class_id)!;
  return {
    assignment: {
      id: a.id, title: a.title, subject: cls.subject, grade: cls.grade, group_name: cls.group_name,
      instructions: a.instructions, assignment_type: a.assignment_type, assignment_number: a.assignment_number,
      questions: a.questions, max_score: a.max_score, rubric: a.rubric ? a.rubric.criteria.map((c) => `${c.name} (${c.max_points})`).join('\n') : null,
    },
    submissions: db.submissions
      .filter((s) => s.assignment_id === a.id)
      .map((s) => ({
        id: s.id,
        content: s.content,
        score: s.review.score,
        feedback: s.review.feedback,
        status: s.review.status === 'released' || s.review.status === 'approved' ? 'graded' : 'pending',
        submitted_at: s.submitted_at,
        graded_at: s.review.approved_at,
        ai_score: s.review.original_ai_score,
        ai_feedback: s.review.feedback,
        grading_method: s.review.original_ai_score !== null ? 'ai' : null,
        released: s.review.status === 'released' ? 1 : 0,
        student_id: s.student_id,
        ...studentName(s.student_id),
      })),
  };
}

function audit(subId: string, action: 'ai_draft' | 'edit' | 'approve' | 'release', oldScore: number | null, newScore: number | null, note: string | null = null) {
  (db.audit[subId] ??= []).push({ id: newId('au'), action, actor_name: 'Guadalupe Hernández Ríos', at: nowS(), old_score: oldScore, new_score: newScore, note });
}

function generateQuestions(prompt: string, unitName: string): AssignmentQuestion[] {
  const libro = 'Saberes y pensamiento científico. Segundo grado';
  const f = (pagina: number) => [{ chunkId: `ch-${pagina}`, libro, materia: 'Matemáticas', pagina, excerpt: `Fragmento de "${unitName}", página ${pagina}.` }];
  return [
    { text: `Según tu libro, ¿cuál es la idea principal de "${unitName}"?`, type: 'open', points: 30, fuentes: f(80) },
    { text: `Resuelve: 4x + 6 = 30. ¿Cuánto vale x?`, type: 'mcq', points: 20, options: ['x = 4', 'x = 6', 'x = 9', 'x = 24'], answer: 'x = 6', fuentes: f(84) },
    { text: 'Toda ecuación lineal con una incógnita tiene exactamente una solución.', type: 'true_false', points: 20, options: ['Verdadero', 'Falso'], answer: 'Verdadero', fuentes: f(81) },
    { text: `Relaciona "${prompt.slice(0, 60)}" con un ejemplo de tu vida diaria y explícalo.`, type: 'open', points: 30, fuentes: f(90) },
  ];
}

export const teacherHandlers = [
  http.get(api('/teacher/classes'), async ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    await latency();
    return HttpResponse.json(teacherClasses(u.id).map(toClassRow));
  }),

  http.get(api('/teacher/classes/:id'), ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const c = teacherClasses(u.id).find((x) => x.id === params.id);
    return c ? HttpResponse.json(toClassRow(c)) : notFound();
  }),

  http.get(api('/teacher/class-stats'), ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const url = new URL(request.url);
    const key = `${url.searchParams.get('grade')}-${url.searchParams.get('group')}`;
    return HttpResponse.json(classStats[key] ?? { totalStudents: 0, activeToday: 0, promptsToday: 0 });
  }),

  http.get(api('/teacher/students/:grade/:group'), ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const cls = teacherClasses(u.id).find((c) => String(c.grade) === params.grade && c.group_name === params.group);
    const activity: Record<string, [number, number | null]> = {
      'u-stu-1': [12, now - 600], 's-2': [7, now - 3600], 's-3': [0, now - 9 * 86400], 's-4': [0, null], 's-5': [5, now - 7200], 's-6': [2, now - 86400],
    };
    const rows: StudentStat[] = (cls?.student_ids ?? []).map((id) => ({
      id, ...studentName(id), prompts_today: activity[id]?.[0] ?? 0,
      last_activity: (activity[id]?.[1] ?? 0) >= now - 86400 ? activity[id]![1] : null, last_seen: activity[id]?.[1] ?? null,
    }));
    return HttpResponse.json(rows);
  }),

  http.get(api('/teacher/class-activity'), async ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    await latency();
    const url = new URL(request.url);
    const cls = teacherClasses(u.id).find((c) => String(c.grade) === url.searchParams.get('grade') && c.group_name === url.searchParams.get('group'));
    if (!cls) return forbidden();
    const prompts = mockPrompts.filter((p) => cls.student_ids.includes(p.student_id));
    const count = <K extends 'agent' | 'subject'>(key: K) =>
      Object.entries(prompts.reduce<Record<string, number>>((m, p) => ({ ...m, [p[key]]: (m[p[key]] ?? 0) + 1 }), {}))
        .map(([k, n]) => ({ [key]: k, count: n }))
        .sort((a, b) => b.count - a.count);
    return HttpResponse.json({
      recentPrompts: prompts.slice(0, 12).map((p) => ({ id: p.id, agent: p.agent, subject: p.subject, prompt: p.prompt, created_at: p.created_at, ...studentName(p.student_id) })),
      agentUsage: count('agent'),
      topSubjects: count('subject'),
    });
  }),

  http.get(api('/teacher/monitor'), async ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    await latency(200);
    const url = new URL(request.url);
    const grade = url.searchParams.get('grade');
    const group = url.searchParams.get('group');
    const agent = url.searchParams.get('agent');
    const limit = Number(url.searchParams.get('limit') ?? 50);
    const classes = teacherClasses(u.id).filter((c) => (!grade || String(c.grade) === grade) && (!group || c.group_name === group));
    const ids = new Set(classes.flatMap((c) => c.student_ids));
    const rows = mockPrompts
      .filter((p) => ids.has(p.student_id) && (!agent || p.agent === agent))
      .slice(0, limit)
      .map((p) => {
        const st = db.students.find((s) => s.id === p.student_id)!;
        return { id: p.id, agent: p.agent, subject: p.subject, prompt: p.prompt, response_preview: p.response_preview, created_at: p.created_at, nombre: st.nombre, apellido: st.apellido, grade: st.grade, group_name: st.group_name };
      });
    return HttpResponse.json(rows);
  }),

  http.get(api('/teacher/student/:id'), async ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    await latency();
    const st = db.students.find((s) => s.id === params.id);
    if (!st || !teacherClasses(u.id).some((c) => c.student_ids.includes(st.id))) return forbidden();
    const prompts = mockPrompts.filter((p) => p.student_id === st.id);
    const subjects = Object.entries(prompts.reduce<Record<string, number>>((m, p) => ({ ...m, [p.subject]: (m[p.subject] ?? 0) + 1 }), {})).map(([subject, count]) => ({ subject, count }));
    return HttpResponse.json({
      id: st.id, nombre: st.nombre, apellido: st.apellido, grade: st.grade, group_name: st.group_name,
      promptsToday: prompts.filter((p) => p.created_at > nowS() - 86400).length, totalPrompts: prompts.length * 3, sessions: 9, subjects,
    });
  }),

  http.get(api('/teacher/student/:id/prompts'), ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const st = db.students.find((s) => s.id === params.id);
    if (!st || !teacherClasses(u.id).some((c) => c.student_ids.includes(st.id))) return forbidden();
    return HttpResponse.json({
      student: { id: st.id, nombre: st.nombre, apellido: st.apellido, grade: st.grade, group_name: st.group_name },
      prompts: mockPrompts.filter((p) => p.student_id === st.id).map((p) => ({ id: p.id, agent: p.agent, subject: p.subject, prompt: p.prompt, response_preview: p.response_preview, created_at: p.created_at })),
    });
  }),

  http.get(api('/teacher/curriculum'), async ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    await latency();
    const classId = new URL(request.url).searchParams.get('classId') ?? '';
    const cur = db.curriculum[classId];
    return cur ? HttpResponse.json(cur) : notFound();
  }),

  http.post(api('/teacher/assignments/generate'), async ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    await latency(1200);
    const body = (await request.json()) as GenerateAssignmentData;
    if (!body.prompt?.trim()) return badRequest('Describe la tarea que quieres crear');
    const cur = body.classId ? db.curriculum[body.classId] : undefined;
    const units = cur?.books.flatMap((b) => b.disciplines.flatMap((d) => d.units.flatMap((n) => [n, ...n.children]))) ?? [];
    const unit = units.find((n) => n.id === body.tocItemId) ?? units[0];
    const questions = generateQuestions(body.prompt, unit?.title ?? 'el tema');
    const result: GenerateAssignmentResult = {
      assignmentType: 'qa',
      title: unit ? `${unit.title}: práctica guiada` : 'Tarea',
      instructions: 'Lee con atención cada pregunta. Responde con tus palabras y usa tu libro como apoyo.',
      suggestedMaxScore: 100,
      questions: questions.map((q) => ({ ...q, points: q.points ?? 10, type: q.type ?? 'open' })),
      fuentes: questions.flatMap((q) => q.fuentes ?? []),
      books: cur ? cur.books.map((b) => b.title) : [],
      unitId: unit?.id ?? null,
      unitName: unit?.title ?? null,
      discipline: 'Matemáticas',
    };
    return HttpResponse.json(result);
  }),

  http.post(api('/teacher/assignments'), async ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    await latency();
    const body = (await request.json()) as CreateAssignmentData;
    const cls = teacherClasses(u.id).find((c) => c.id === body.classId);
    if (!cls) return forbidden();
    const number = db.assignments.filter((a) => a.class_id === cls.id).length + 1;
    const a: MockAssignment = {
      id: newId('a'), class_id: cls.id, teacher_id: u.id, teacher_nombre: u.nombre, teacher_apellido: u.apellido,
      title: body.title?.trim() || `Tarea ${number}`, instructions: body.instructions, assignment_type: body.assignmentType ?? 'qa',
      questions: body.questions ?? [], max_score: body.maxScore ?? 100, due_at: body.dueAt ?? null, created_at: nowS(),
      assignment_number: number,
      rubric: body.rubric?.trim() ? { id: newId('r'), criteria: parseCriteria(body.rubric), source_filename: null } : null,
    };
    db.assignments.push(a);
    return HttpResponse.json({ id: a.id, grade: cls.grade, group_name: cls.group_name, subject: cls.subject, assignment_number: number });
  }),

  http.get(api('/teacher/assignments'), async ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    await latency();
    const rows: TeacherAssignmentListItem[] = db.assignments
      .filter((a) => a.teacher_id === u.id)
      .sort((a, b) => b.created_at - a.created_at)
      .map((a) => {
        const cls = db.classes.find((c) => c.id === a.class_id)!;
        const subs = db.submissions.filter((s) => s.assignment_id === a.id);
        return {
          id: a.id, grade: cls.grade, group_name: cls.group_name, subject: cls.subject, title: a.title, instructions: a.instructions,
          due_at: a.due_at, created_at: a.created_at, assignment_type: a.assignment_type, max_score: a.max_score,
          assignment_number: a.assignment_number, submission_count: subs.length,
          pending_count: subs.filter((s) => s.review.status !== 'released').length,
        };
      });
    return HttpResponse.json(rows);
  }),

  http.delete(api('/teacher/assignments/:id'), ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const a = ownAssignment(u.id, String(params.id));
    if (isResponse(a)) return a;
    db.assignments = db.assignments.filter((x) => x.id !== a.id);
    db.submissions = db.submissions.filter((s) => s.assignment_id !== a.id);
    return HttpResponse.json({ ok: true });
  }),

  http.get(api('/teacher/assignments/:id/submissions'), ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const a = ownAssignment(u.id, String(params.id));
    return isResponse(a) ? a : HttpResponse.json(submissionsResponse(a));
  }),

  http.get(api('/teacher/assignments/:id/csv'), ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const a = ownAssignment(u.id, String(params.id));
    if (isResponse(a)) return a;
    const lines = ['Estudiante,Estado,Calificación IA,Bonus,Calificación final'];
    for (const s of db.submissions.filter((x) => x.assignment_id === a.id)) {
      const n = studentName(s.student_id);
      const final = s.review.score === null ? '' : String(s.review.score + s.review.bonus_points);
      lines.push(`"${n.nombre} ${n.apellido}",${s.review.status},${s.review.original_ai_score ?? ''},${s.review.bonus_points},${final}`);
    }
    return HttpResponse.json({ csv: lines.join('\n'), filename: `${a.title}.csv` });
  }),

  // AI draft for every ungraded submission (existing endpoint).
  http.post(api('/teacher/assignments/:id/ai-grade'), async ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const a = ownAssignment(u.id, String(params.id));
    if (isResponse(a)) return a;
    await latency(1500);
    const results = [];
    for (const s of db.submissions.filter((x) => x.assignment_id === a.id && x.review.status === 'ungraded')) {
      const draft = draftGrade(a, s.content);
      s.review = { ...s.review, ...draft, status: 'draft' };
      audit(s.id, 'ai_draft', null, draft.score);
      results.push({ submissionId: s.id, ai_score: draft.score ?? 0, ai_feedback: draft.feedback ?? '' });
    }
    return HttpResponse.json({ graded: results.length, results });
  }),

  // ── Proposed: US-03 review ────────────────────────────────────────────────
  http.get(api('/teacher/assignments/:id/review'), async ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    await latency();
    const a = ownAssignment(u.id, String(params.id));
    if (isResponse(a)) return a;
    const base = submissionsResponse(a);
    const body: AssignmentReview = {
      assignment: { ...base.assignment, due_at: a.due_at, class_size: db.classes.find((c) => c.id === a.class_id)?.student_ids.length ?? 0 },
      rubric: a.rubric,
      ai_draft_cap: AI_DRAFT_CAP,
      submissions: base.submissions.map((s) => {
        const sub = db.submissions.find((x) => x.id === s.id)!;
        return { ...s, review: sub.review, answers: parseAnswers(sub.content) };
      }),
    };
    return HttpResponse.json(body);
  }),

  http.post(api('/teacher/submissions/:id/approve'), async ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const sub = db.submissions.find((s) => s.id === params.id);
    if (!sub) return notFound();
    const a = ownAssignment(u.id, sub.assignment_id);
    if (isResponse(a)) return a;
    const body = (await request.json()) as ApproveData;
    const maxBonus = Math.round(a.max_score * (1 - AI_DRAFT_CAP));
    if (body.bonus_points < 0 || body.bonus_points > maxBonus) return badRequest(`El bonus debe estar entre 0 y ${maxBonus}`);
    if (body.score < 0 || body.score + body.bonus_points > a.max_score) return badRequest('La calificación excede el puntaje máximo');
    if (body.score !== sub.review.score || body.bonus_points !== sub.review.bonus_points) {
      audit(sub.id, 'edit', sub.review.score, body.score, body.bonus_points ? `Bonus +${body.bonus_points}` : null);
    }
    sub.review = {
      ...sub.review, score: body.score, bonus_points: body.bonus_points, feedback: body.feedback,
      criteria: body.criteria ?? sub.review.criteria, status: sub.review.status === 'released' ? 'released' : 'approved', approved_at: nowS(),
    };
    audit(sub.id, 'approve', body.score, body.score);
    return HttpResponse.json(sub.review);
  }),

  http.post(api('/teacher/submissions/:id/release'), ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const sub = db.submissions.find((s) => s.id === params.id);
    if (!sub) return notFound();
    const a = ownAssignment(u.id, sub.assignment_id);
    if (isResponse(a)) return a;
    if (sub.review.status !== 'approved') return badRequest('Aprueba la calificación antes de publicarla');
    sub.review = { ...sub.review, status: 'released', released_at: nowS() };
    audit(sub.id, 'release', sub.review.score, sub.review.score);
    return HttpResponse.json(sub.review);
  }),

  http.post(api('/teacher/assignments/:id/approve-drafts'), ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const a = ownAssignment(u.id, String(params.id));
    if (isResponse(a)) return a;
    let approved = 0;
    for (const s of db.submissions.filter((x) => x.assignment_id === a.id && x.review.status === 'draft')) {
      s.review = { ...s.review, status: 'approved', approved_at: nowS() };
      audit(s.id, 'approve', s.review.score, s.review.score);
      approved++;
    }
    return HttpResponse.json({ approved });
  }),

  http.post(api('/teacher/assignments/:id/release-approved'), ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const a = ownAssignment(u.id, String(params.id));
    if (isResponse(a)) return a;
    let released = 0;
    for (const s of db.submissions.filter((x) => x.assignment_id === a.id && x.review.status === 'approved')) {
      s.review = { ...s.review, status: 'released', released_at: nowS() };
      audit(s.id, 'release', s.review.score, s.review.score);
      released++;
    }
    return HttpResponse.json({ released });
  }),

  http.get(api('/teacher/submissions/:id/history'), ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    return HttpResponse.json([...(db.audit[String(params.id)] ?? [])].reverse());
  }),

  // ── Proposed: US-02 rubrics ───────────────────────────────────────────────
  http.post(api('/teacher/rubrics/parse'), async ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    await latency(900);
    const body = (await request.json()) as { text?: string; fileId?: string };
    let criteria: RubricCriterion[];
    if (body.text) {
      criteria = parseCriteria(body.text);
    } else {
      criteria = [
        { id: newId('k'), name: 'Comprensión del tema', description: 'Demuestra que entiende los conceptos.', max_points: 40 },
        { id: newId('k'), name: 'Uso de evidencia del libro', description: 'Cita o parafrasea el libro.', max_points: 30 },
        { id: newId('k'), name: 'Redacción y ortografía', description: 'Texto claro y bien escrito.', max_points: 30 },
      ];
    }
    return HttpResponse.json({ criteria });
  }),

  http.put(api('/teacher/assignments/:id/rubric'), async ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const a = ownAssignment(u.id, String(params.id));
    if (isResponse(a)) return a;
    const body = (await request.json()) as { criteria: RubricCriterion[]; source_filename: string | null };
    const total = body.criteria.reduce((s, c) => s + c.max_points, 0);
    if (total !== a.max_score) return badRequest(`Los criterios suman ${total}; deben sumar ${a.max_score}`);
    a.rubric = { id: a.rubric?.id ?? newId('r'), criteria: body.criteria, source_filename: body.source_filename };
    // Existing drafts get a per-criterion breakdown against the new rubric.
    for (const s of db.submissions.filter((x) => x.assignment_id === a.id && x.review.status === 'draft')) {
      s.review.criteria = criteriaFor(a.rubric, (s.review.score ?? 0) / Math.max(1, a.max_score * AI_DRAFT_CAP));
    }
    return HttpResponse.json(a.rubric);
  }),

  http.delete(api('/teacher/assignments/:id/rubric'), ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const a = ownAssignment(u.id, String(params.id));
    if (isResponse(a)) return a;
    a.rubric = null;
    return HttpResponse.json({ ok: true });
  }),
];

/** One criterion per line: "Nombre (puntos)" or "Nombre - puntos". */
function parseCriteria(text: string): RubricCriterion[] {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line, i) => {
      const m = /^(.*?)[\s:–-]*\(?(\d+)\s*(?:pts?|puntos)?\)?$/i.exec(line);
      return { id: newId('k'), name: (m?.[1] ?? line).trim() || `Criterio ${i + 1}`, max_points: m ? Number(m[2]) : 10 };
    });
}
