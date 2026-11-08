import { http, HttpResponse } from 'msw';
import type { AdminClass, ClassNote, PromptLimit, QuizQuestion, SetLimitsData, StudentQuizHistoryItem, SubmissionFile, TocItem } from '@/api';
import type { MockClass, MockNote } from '../db';
import { db, submissionFiles } from '../db';
import { api, badRequest, forbidden, isResponse, latency, newId, notFound, nowS, requireRole } from './util';
import { QUIZ_GENERATION_COUNT, validateQuizQuestions } from '@shared/assessments/quizQuestions';
import { draftPublishedResponse, markMockDraftPublished } from './drafts';
import { mockFileSource, mockFileSourceRef } from './files';

/**
 * Endpoints the redesigned screens added that the original mocks never needed:
 * student notes, description-only file assignments, the live quiz flow, the admin
 * class list and limits, logout, and the Google sign-in start (unavailable in mocks).
 */

const MAX_FILE_BYTES = 10 * 1024 * 1024;

/** A tiny text file so downloads work in mock mode without real storage. */
const sampleFile = (filename: string): SubmissionFile => ({
  filename,
  mime_type: 'text/plain',
  file_data: btoa('Archivo de ejemplo del modo demo de ArcadIA.'),
});

const studentClasses = (studentId: string) => db.classes.filter((c) => c.student_ids.includes(studentId));

function teacherName(c: MockClass) {
  const t = db.teachers.find((x) => c.teacher_ids.includes(x.id));
  return { teacher_nombre: t?.nombre ?? '', teacher_apellido: t?.apellido ?? '' };
}

function noteFor(c: MockClass, n: MockNote): ClassNote {
  return { ...n, subject: c.subject, ...teacherName(c) };
}

function findNoteFile(fileId: string) {
  for (const n of db.notes) {
    const f = n.files.find((x) => x.id === fileId);
    if (f) return { note: n, file: f };
  }
  return null;
}

function adminClass(c: MockClass): AdminClass {
  const t = db.teachers.find((x) => x.id === c.teacher_ids[0]);
  return {
    id: c.id, grade: c.grade, group_name: c.group_name, subject: c.subject, is_active: c.is_active,
    teacher_id: t?.id ?? '', teacher_nombre: t?.nombre ?? '', teacher_apellido: t?.apellido ?? '',
    student_count: c.student_ids.length, day_of_week: c.day_of_week, start_time: c.start_time, end_time: c.end_time,
  };
}

const QUIZ_BANK: QuizQuestion[] = [
  { pregunta: '¿Cuál es el valor de x en x + 9 = 15?', opciones: ['x = 5', 'x = 6', 'x = 24', 'x = 9'], respuesta: 'x = 6', explicacion: 'Resta 9 en ambos lados.' },
  { pregunta: '¿Qué operación deshace una suma?', opciones: ['La resta', 'La multiplicación', 'La división', 'La raíz'], respuesta: 'La resta', explicacion: 'La resta es la inversa de la suma.' },
  { pregunta: 'Si 4x = 28, ¿cuánto vale x?', opciones: ['x = 7', 'x = 24', 'x = 32', 'x = 4'], respuesta: 'x = 7', explicacion: 'Divide 28 entre 4.' },
  { pregunta: '¿Qué es una ecuación?', opciones: ['Una igualdad con incógnitas', 'Una suma', 'Una gráfica', 'Una fracción'], respuesta: 'Una igualdad con incógnitas', explicacion: 'Tiene un signo igual y al menos una incógnita.' },
  { pregunta: 'Si 2x - 4 = 10, ¿cuánto vale x?', opciones: ['x = 3', 'x = 7', 'x = 14', 'x = 12'], respuesta: 'x = 7', explicacion: 'Suma 4 y divide entre 2.' },
];

export const v2Handlers = [
  http.post(api('/auth/logout'), () => HttpResponse.json({ ok: true })),

  // Google sign-in needs the real provider; the screen shows its "unavailable" message.
  http.get(api('/auth/google/start'), () => HttpResponse.json({ error: 'Google no está disponible en el modo demo' }, { status: 503 })),

  // ── Student ────────────────────────────────────────────────────────────────
  http.get(api('/student/toc/:subject'), ({ request, params }) => {
    const u = requireRole(request, 'estudiante');
    if (isResponse(u)) return u;
    const cls = studentClasses(u.id).find((c) => c.subject === params.subject);
    const cur = cls ? db.curriculum[cls.id] : undefined;
    const rows: TocItem[] = [];
    for (const book of cur?.books ?? []) {
      for (const d of book.disciplines) {
        for (const unit of d.units) {
          for (const n of [unit, ...unit.children]) {
            rows.push({ id: n.id, unit_name: n.title, page_number: n.pageStart, book_title: book.title, subject: cls?.subject, item_order: rows.length, depth: n.depth, discipline: d.name, parent_id: n === unit ? null : unit.id });
          }
        }
      }
    }
    return HttpResponse.json(rows);
  }),

  http.get(api('/student/quiz-history'), ({ request }) => {
    const u = requireRole(request, 'estudiante');
    if (isResponse(u)) return u;
    const subject = new URL(request.url).searchParams.get('subject');
    const rows: StudentQuizHistoryItem[] = db.attempts
      .filter((a) => a.student_id === u.id && a.submitted_at !== null && a.score !== null)
      .flatMap((a) => {
        const q = db.quizzes.find((x) => x.id === a.quiz_id);
        const c = q && db.classes.find((x) => x.id === q.class_id);
        if (!q || !c || (subject && c.subject !== subject)) return [];
        return [{
          id: a.id, title: q.title, grade: c.grade, subject: c.subject, quiz_number: q.quiz_number,
          score: a.score ?? 0, total: a.total ?? q.questions.length, submitted_at: a.submitted_at ?? nowS(),
          teacher_nombre: q.teacher_nombre, teacher_apellido: q.teacher_apellido,
        }];
      });
    return HttpResponse.json(rows);
  }),

  http.get(api('/student/class-notes'), async ({ request }) => {
    const u = requireRole(request, 'estudiante');
    if (isResponse(u)) return u;
    await latency(200);
    const date = new URL(request.url).searchParams.get('date');
    const rows = studentClasses(u.id).flatMap((c) =>
      db.notes.filter((n) => n.class_id === c.id && (!date || n.note_date === date)).map((n) => noteFor(c, n)),
    );
    return HttpResponse.json(rows);
  }),

  http.get(api('/student/class-note-files/:fileId'), ({ request, params }) => {
    const u = requireRole(request, 'estudiante');
    if (isResponse(u)) return u;
    const found = findNoteFile(String(params.fileId));
    if (!found || !studentClasses(u.id).some((c) => c.id === found.note.class_id)) return notFound();
    return HttpResponse.json(sampleFile(found.file.filename));
  }),

  http.post(api('/student/assignments/:id/submit-file'), async ({ request, params }) => {
    const u = requireRole(request, 'estudiante');
    if (isResponse(u)) return u;
    await latency(600);
    const classIds = studentClasses(u.id).map((c) => c.id);
    const a = db.assignments.find((x) => x.id === params.id && classIds.includes(x.class_id));
    if (!a) return notFound();
    if (db.submissions.some((s) => s.assignment_id === a.id && s.student_id === u.id)) return badRequest('Ya entregaste esta tarea');
    const body = (await request.json()) as { file?: { filename: string; file_data: string }; content?: string };
    if (!body.file?.filename || !body.file.file_data) return badRequest('Adjunta un archivo');
    if (Math.floor((body.file.file_data.length * 3) / 4) > MAX_FILE_BYTES) return badRequest('El archivo supera 10 MB');
    const sub = {
      id: newId('sub'), assignment_id: a.id, student_id: u.id, content: body.content ?? '', submitted_at: nowS(),
      review: { status: 'ungraded' as const, original_ai_score: null, score: null, bonus_points: 0, feedback: null, criteria: [], approved_at: null, released_at: null },
    };
    db.submissions.push(sub);
    submissionFiles.set(sub.id, { filename: body.file.filename, mime_type: 'application/octet-stream', file_data: body.file.file_data });
    return HttpResponse.json({ id: sub.id, status: 'pending', released: false, score: null, feedback: null, grade_pending: true });
  }),

  http.get(api('/student/submissions/:id/preview'), ({ request, params }) => {
    const u = requireRole(request, 'estudiante');
    if (isResponse(u)) return u;
    const sub = db.submissions.find((s) => s.id === params.id && s.student_id === u.id);
    if (!sub) return notFound();
    const file = submissionFiles.get(sub.id) ?? sampleFile('entrega.txt');
    const preview_text = file.mime_type === 'text/plain'
      ? new TextDecoder().decode(Uint8Array.from(atob(file.file_data), character => character.charCodeAt(0)))
      : undefined;
    return HttpResponse.json({ ...file, preview_text });
  }),

  http.get(api('/student/submissions/:id/file'), ({ request, params }) => {
    const u = requireRole(request, 'estudiante');
    if (isResponse(u)) return u;
    const sub = db.submissions.find((s) => s.id === params.id && s.student_id === u.id);
    if (!sub) return notFound();
    return HttpResponse.json(submissionFiles.get(sub.id) ?? sampleFile('entrega.txt'));
  }),

  // ── Teacher ────────────────────────────────────────────────────────────────
  http.get(api('/teacher/submissions/:id/:action'), ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    if (params.action !== 'file' && params.action !== 'preview') return notFound();
    const sub = db.submissions.find((s) => s.id === params.id);
    const a = sub && db.assignments.find((x) => x.id === sub.assignment_id);
    if (!sub || a?.teacher_id !== u.id) return notFound();
    return HttpResponse.json(submissionFiles.get(sub.id) ?? sampleFile('entrega.txt'));
  }),

  http.post(api('/teacher/assignments/submissions/:id/confirm'), async ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const sub = db.submissions.find((s) => s.id === params.id);
    const a = sub && db.assignments.find((x) => x.id === sub.assignment_id);
    const c = a && db.classes.find((x) => x.id === a.class_id);
    if (!sub || !a || !c?.teacher_ids.includes(u.id)) return notFound();
    const body = (await request.json()) as { score: number; feedback: string };
    if (!(body.score >= 0 && body.score <= a.max_score)) return badRequest(`La calificación debe estar entre 0 y ${a.max_score}`);
    sub.review = { ...sub.review, score: body.score, feedback: body.feedback, status: 'released', approved_at: nowS(), released_at: nowS() };
    return HttpResponse.json({ ok: true, score: body.score, released: true });
  }),

  http.post(api('/teacher/class-notes/:classId/files'), async ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    if (!db.classes.some((c) => c.id === params.classId && c.teacher_ids.includes(u.id))) return forbidden();
    const body = (await request.json()) as { note_date: string; filename: string; mime_type: string; file_data: string };
    if (Math.floor((body.file_data.length * 3) / 4) > MAX_FILE_BYTES) return badRequest('El archivo supera 10 MB');
    let note = db.notes.find((n) => n.class_id === params.classId && n.note_date === body.note_date);
    if (!note) {
      note = { id: newId('n'), class_id: String(params.classId), note_date: body.note_date, content: '', files: [], created_at: nowS(), updated_at: nowS() };
      db.notes.push(note);
    }
    const file = { id: newId('nf'), note_id: note.id, filename: body.filename, mime_type: body.mime_type, file_size: Math.floor((body.file_data.length * 3) / 4), created_at: nowS(), file_id: null };
    note.files.push(file);
    return HttpResponse.json(file);
  }),

  http.get(api('/teacher/class-note-files/:fileId'), ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const found = findNoteFile(String(params.fileId));
    if (!found || !db.classes.some((c) => c.id === found.note.class_id && c.teacher_ids.includes(u.id))) return notFound();
    return HttpResponse.json(sampleFile(found.file.filename));
  }),

  http.post(api('/teacher/quiz'), async ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    await latency(1200);
    const body = (await request.json()) as { classId?: string; topic: string; questions?: number; language?: 'es' | 'en'; fileIds?: unknown };
    const cls = db.classes.find((c) => c.id === body.classId && c.teacher_ids.includes(u.id));
    if (!cls) return notFound();
    const sourceFiles = mockFileSource(u.id, body.fileIds);
    if (isResponse(sourceFiles)) return sourceFiles;
    const count = Math.min(Math.max(Number(body.questions) || 5, QUIZ_GENERATION_COUNT.min), QUIZ_GENERATION_COUNT.max);
    const questions = Array.from({ length: count }, (_, i) => QUIZ_BANK[i % QUIZ_BANK.length]!);
    return HttpResponse.json({
      questions, topic: body.topic, grade: cls.grade, subject: cls.subject, language: body.language ?? 'es',
      ...(sourceFiles.length ? {
        books: sourceFiles.map((f) => f.filename),
        fuentes: sourceFiles.map((file) => mockFileSourceRef(file, cls.subject)),
        files: sourceFiles.map(({ id, filename }) => ({ id, filename })),
        truncated: false,
      } : {}),
    });
  }),

  http.post(api('/teacher/quizzes/publish'), async ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const body = (await request.json()) as { classId: string; questions: unknown; draftId?: unknown };
    if (!body.classId || !Array.isArray(body.questions) || !body.questions.length) return badRequest('Clase y preguntas son requeridos');
    const checked = validateQuizQuestions(body.questions);
    if (!checked.ok) {
      return HttpResponse.json({
        error: 'Preguntas del cuestionario inválidas',
        errorCode: 'quiz_questions_invalid',
        errorParams: { question: checked.index === null ? '' : checked.index + 1, problem: checked.problem },
      }, { status: 400 });
    }
    const cls = db.classes.find((c) => c.id === body.classId && c.teacher_ids.includes(u.id));
    if (!cls) return notFound();
    const number = Math.max(0, ...db.quizzes.filter((q) => q.class_id === cls.id).map((q) => q.quiz_number)) + 1;
    const quiz = {
      id: newId('q'), class_id: cls.id, teacher_id: u.id, teacher_nombre: u.nombre, teacher_apellido: u.apellido,
      title: `Cuestionario ${number}`, topic: '', time_limit_minutes: null, quiz_number: number, created_at: nowS(),
      questions: checked.questions.map((q) => ({ ...q, type: 'mcq' as const, fuentes: [] })),
    };
    if (!markMockDraftPublished(u.id, body.draftId, 'quiz', quiz.id)) return draftPublishedResponse();
    db.quizzes.push(quiz);
    return HttpResponse.json({ id: quiz.id, title: quiz.title });
  }),

  // ── Admin ──────────────────────────────────────────────────────────────────
  http.get(api('/admin/classes'), async ({ request }) => {
    const u = requireRole(request, 'admin');
    if (isResponse(u)) return u;
    await latency();
    return HttpResponse.json(db.classes.map(adminClass));
  }),

  http.post(api('/admin/classes'), async ({ request }) => {
    const u = requireRole(request, 'admin');
    if (isResponse(u)) return u;
    const body = (await request.json()) as { teacher_id: string; grade: number; group_name: string; subject: string };
    if (!body.teacher_id || !body.subject?.trim() || !body.group_name?.trim()) return badRequest('Completa todos los campos');
    const group = body.group_name.trim().toUpperCase();
    const c: MockClass = {
      id: newId('c'), teacher_ids: [body.teacher_id], grade: body.grade, group_name: group, subject: body.subject.trim(), is_active: 1,
      day_of_week: null, start_time: null, end_time: null, textbook_id: null,
      student_ids: db.students.filter((s) => s.grade === body.grade && s.group_name === group).map((s) => s.id),
    };
    db.classes.push(c);
    return HttpResponse.json({ id: c.id });
  }),

  http.patch(api('/admin/classes/:id/schedule'), async ({ request, params }) => {
    const u = requireRole(request, 'admin');
    if (isResponse(u)) return u;
    const c = db.classes.find((x) => x.id === params.id);
    if (!c) return notFound();
    const body = (await request.json()) as { day_of_week: number | null; start_time: string | null; end_time: string | null };
    if (body.start_time && body.end_time && body.start_time >= body.end_time) return badRequest('La hora de fin debe ser después de la de inicio');
    c.day_of_week = body.day_of_week;
    c.start_time = body.start_time;
    c.end_time = body.end_time;
    return HttpResponse.json({ ok: true });
  }),

  http.get(api('/admin/limits'), ({ request }) => {
    const u = requireRole(request, 'admin');
    if (isResponse(u)) return u;
    const q = new URL(request.url).searchParams;
    const grade = q.get('grade');
    const group = q.get('group');
    const rows: PromptLimit[] = db.teacherLimits
      .filter((l) => (!grade || l.grade === Number(grade)) && (!group || l.group_name === group))
      .map(({ teacher_id: _t, ...l }) => l);
    return HttpResponse.json(rows);
  }),

  http.put(api('/admin/limits'), async ({ request }) => {
    const u = requireRole(request, 'admin');
    if (isResponse(u)) return u;
    const body = (await request.json()) as SetLimitsData;
    if (body.dailyLimit < 1 || body.buscaDailyLimit < 1) return badRequest('Los límites deben ser al menos 1');
    const existing = db.teacherLimits.find((l) => l.grade === (body.grade ?? null) && l.group_name === (body.groupName ?? null));
    const values = { daily_limit: body.dailyLimit, busca_daily_limit: body.buscaDailyLimit, is_enabled: body.isEnabled ? 1 : 0 };
    if (existing) Object.assign(existing, values);
    else db.teacherLimits.push({ id: newId('lim'), teacher_id: u.id, grade: body.grade ?? null, group_name: body.groupName ?? null, ...values });
    return HttpResponse.json({ ok: true });
  }),
];
