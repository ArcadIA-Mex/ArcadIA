import { http, HttpResponse } from 'msw';
import type { SetConceptsData, TeacherQuizHistoryQuiz, TeacherQuizHistoryResponse } from '@/api';
import type { MixedQuizQuestion, OpenAnswerResult, QuizAttemptReview, QuizGenerateInput, QuizReview, TeacherQuizHistoryExtras } from '@/api/proposed';
import { OPEN_SCORES } from '@/api/proposed';
import type { MockAttempt } from '../db';
import { db } from '../db';
import { api, badRequest, forbidden, isResponse, latency, newId, notFound, nowS, requireRole } from './util';

const LIBRO = 'Saberes y pensamiento científico. Segundo grado';

const MCQ_BANK: Array<Omit<MixedQuizQuestion, 'type' | 'fuentes'> & { pagina: number }> = [
  { pregunta: '¿Cuál es el valor de x en x + 9 = 15?', opciones: ['x = 5', 'x = 6', 'x = 24', 'x = 9'], respuesta: 'x = 6', explicacion: 'Resta 9 en ambos lados.', pagina: 80 },
  { pregunta: '¿Qué operación deshace una suma?', opciones: ['La resta', 'La multiplicación', 'La división', 'La raíz'], respuesta: 'La resta', explicacion: 'La resta es la inversa de la suma.', pagina: 81 },
  { pregunta: 'Si 4x = 28, ¿cuánto vale x?', opciones: ['x = 7', 'x = 24', 'x = 32', 'x = 4'], respuesta: 'x = 7', explicacion: 'Divide 28 entre 4.', pagina: 82 },
  { pregunta: '¿Cuál ecuación tiene como solución x = 3?', opciones: ['2x + 1 = 7', 'x − 3 = 3', '3x = 1', 'x + 3 = 3'], respuesta: '2x + 1 = 7', explicacion: '2(3) + 1 = 7.', pagina: 84 },
  { pregunta: 'En 5x − 10 = 0, ¿cuál es el primer paso?', opciones: ['Sumar 10', 'Dividir entre 10', 'Restar 5', 'Multiplicar por 5'], respuesta: 'Sumar 10', explicacion: 'Primero se aísla el término con x.', pagina: 85 },
];

const OPEN_BANK = [
  { pregunta: 'Explica con tus palabras qué significa resolver una ecuación.', explicacion: 'Encontrar el valor que hace verdadera la igualdad.', pagina: 78 },
  { pregunta: 'Inventa un problema de la vida diaria que se resuelva con una ecuación y resuélvelo.', explicacion: 'Ej.: compré 3 cuadernos iguales y pagué 45 pesos.', pagina: 90 },
  { pregunta: '¿Por qué es importante comprobar el resultado de una ecuación?', explicacion: 'Para verificar que el valor cumple la igualdad.', pagina: 86 },
  { pregunta: 'Describe los pasos para resolver 3x + 4 = 19.', explicacion: 'Restar 4 y dividir entre 3: x = 5.', pagina: 84 },
];

function build(type: 'open' | 'mcq', i: number, unit: string): MixedQuizQuestion {
  if (type === 'mcq') {
    const b = MCQ_BANK[i % MCQ_BANK.length]!;
    return { type, pregunta: b.pregunta, opciones: b.opciones, respuesta: b.respuesta, explicacion: b.explicacion, fuentes: [{ libro: LIBRO, pagina: b.pagina, seccion: unit }] };
  }
  const b = OPEN_BANK[i % OPEN_BANK.length]!;
  return { type, pregunta: b.pregunta, opciones: [], respuesta: '', explicacion: b.explicacion, fuentes: [{ libro: LIBRO, pagina: b.pagina, seccion: unit }] };
}

function attemptReview(a: MockAttempt): QuizAttemptReview {
  const st = db.students.find((s) => s.id === a.student_id);
  return {
    id: a.id, student_id: a.student_id, nombre: st?.nombre ?? '', apellido: st?.apellido ?? '', submitted_at: a.submitted_at!,
    auto_submitted: a.auto_submitted ?? false, answers: a.answers ?? [], mcq_score: a.score ?? 0, open: a.open ?? [],
    status: a.status ?? 'released', released_at: a.released_at ?? null,
  };
}

function ownQuiz(request: Request, quizId: string) {
  const u = requireRole(request, 'docente');
  if (isResponse(u)) return u;
  const q = db.quizzes.find((x) => x.id === quizId);
  if (!q) return notFound();
  return q.teacher_id === u.id ? q : forbidden();
}

function ownAttempt(request: Request, attemptId: string) {
  const attempt = db.attempts.find((a) => a.id === attemptId && a.submitted_at);
  if (!attempt) return notFound();
  const quiz = ownQuiz(request, attempt.quiz_id);
  return isResponse(quiz) ? quiz : { attempt, quiz };
}

function unitTitle(classId: string, tocItemId?: string) {
  const cur = db.curriculum[classId];
  const nodes = cur?.books.flatMap((b) => b.disciplines.flatMap((d) => d.units.flatMap((u) => [u, ...u.children]))) ?? [];
  return nodes.find((n) => n.id === tocItemId)?.title ?? 'Ecuaciones lineales';
}

export const quizHandlers = [
  http.post(api('/teacher/quizzes/generate'), async ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    await latency(1300);
    const body = (await request.json()) as QuizGenerateInput;
    if (body.count < 5 || body.count > 30) return badRequest('El quiz debe tener entre 5 y 30 preguntas');
    if (!db.classes.some((c) => c.id === body.classId && c.teacher_ids.includes(u.id))) return forbidden();
    const unit = unitTitle(body.classId, body.tocItemId);
    const openCount = Math.round(body.count * body.open_ratio);
    const questions = Array.from({ length: body.count }, (_, i) => build(i < openCount ? 'open' : 'mcq', i, unit));
    return HttpResponse.json({ questions, topic: body.topic || unit });
  }),

  http.post(api('/teacher/quizzes/regenerate-question'), async ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    await latency(700);
    const body = (await request.json()) as QuizGenerateInput & { index: number; type: 'open' | 'mcq'; exclude: string[] };
    const bank = body.type === 'mcq' ? MCQ_BANK.length : OPEN_BANK.length;
    const unit = unitTitle(body.classId, body.tocItemId);
    for (let k = 1; k <= bank; k++) {
      const q = build(body.type, body.index + k, unit);
      if (!body.exclude.includes(q.pregunta)) return HttpResponse.json(q);
    }
    return HttpResponse.json(build(body.type, body.index + 1, unit));
  }),

  http.post(api('/teacher/quizzes/publish-v2'), async ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const body = (await request.json()) as { classId: string; topic: string; questions: MixedQuizQuestion[]; time_limit_minutes: number | null };
    const cls = db.classes.find((c) => c.id === body.classId && c.teacher_ids.includes(u.id));
    if (!cls) return forbidden();
    if (body.time_limit_minutes !== null && (body.time_limit_minutes < 5 || body.time_limit_minutes > 120)) return badRequest('El tiempo debe estar entre 5 y 120 minutos');
    const number = Math.max(0, ...db.quizzes.filter((q) => q.class_id === cls.id).map((q) => q.quiz_number)) + 1;
    const quiz = {
      id: newId('q'), class_id: cls.id, teacher_id: u.id, teacher_nombre: u.nombre, teacher_apellido: u.apellido,
      title: `Cuestionario ${number}`, topic: body.topic, questions: body.questions, time_limit_minutes: body.time_limit_minutes, quiz_number: number, created_at: nowS(),
    };
    db.quizzes.push(quiz);
    return HttpResponse.json({ id: quiz.id, quiz_number: number });
  }),

  http.get(api('/teacher/quiz-history'), async ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    await latency();
    const mine = db.quizzes.filter((q) => q.teacher_id === u.id).sort((a, b) => b.created_at - a.created_at);
    const body: { quizzes: Array<TeacherQuizHistoryQuiz & TeacherQuizHistoryExtras>; attempts: TeacherQuizHistoryResponse['attempts'] } = {
      quizzes: mine.map((q) => {
        const cls = db.classes.find((c) => c.id === q.class_id)!;
        const submitted = db.attempts.filter((a) => a.quiz_id === q.id && a.submitted_at);
        return {
          id: q.id, title: q.title, grade: cls.grade, group_name: cls.group_name, subject: cls.subject, quiz_number: q.quiz_number, created_at: q.created_at,
          attempt_count: submitted.length,
          pending_review: submitted.filter((a) => a.status === 'draft' || a.status === 'approved').length,
        };
      }),
      attempts: db.attempts
        .filter((a) => a.submitted_at && mine.some((q) => q.id === a.quiz_id))
        .map((a) => {
          const q = mine.find((x) => x.id === a.quiz_id)!;
          const cls = db.classes.find((c) => c.id === q.class_id)!;
          const st = db.students.find((s) => s.id === a.student_id);
          return {
            id: a.id, quiz_id: q.id, student_id: a.student_id, score: a.score ?? 0, total: a.total ?? 0, submitted_at: a.submitted_at!,
            student_nombre: st?.nombre ?? '', student_apellido: st?.apellido ?? '', quiz_title: q.title, subject: cls.subject, grade: cls.grade, group_name: cls.group_name, quiz_number: q.quiz_number,
          };
        }),
    };
    return HttpResponse.json(body);
  }),

  http.delete(api('/teacher/quizzes/:id'), ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const q = db.quizzes.find((x) => x.id === params.id);
    if (!q) return notFound();
    if (q.teacher_id !== u.id) return forbidden();
    db.quizzes = db.quizzes.filter((x) => x.id !== q.id);
    db.attempts = db.attempts.filter((a) => a.quiz_id !== q.id);
    return HttpResponse.json({ ok: true });
  }),

  // ── Quiz review (US-05): open answers are drafts until the teacher releases them ──
  http.get(api('/teacher/quizzes/:id/review'), async ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    await latency();
    const q = db.quizzes.find((x) => x.id === params.id);
    if (!q) return notFound();
    if (q.teacher_id !== u.id) return forbidden();
    const cls = db.classes.find((c) => c.id === q.class_id)!;
    const body: QuizReview = {
      quiz: {
        id: q.id, title: q.title, topic: q.topic, grade: cls.grade, group_name: cls.group_name, subject: cls.subject,
        time_limit_minutes: q.time_limit_minutes, created_at: q.created_at, class_size: cls.student_ids.length,
      },
      questions: q.questions,
      attempts: db.attempts
        .filter((a) => a.quiz_id === q.id && a.submitted_at)
        .sort((a, b) => b.submitted_at! - a.submitted_at!)
        .map(attemptReview),
    };
    return HttpResponse.json(body);
  }),

  http.post(api('/teacher/quiz-attempts/:id/approve'), async ({ request, params }) => {
    const found = ownAttempt(request, String(params.id));
    if (isResponse(found)) return found;
    const { attempt } = found;
    if (attempt.status === 'released') return badRequest('Esta calificación ya está publicada');
    const { open } = (await request.json()) as { open: OpenAnswerResult[] };
    const grades = attempt.open ?? [];
    for (const g of grades) {
      const r = open.find((x) => x.question_index === g.question_index);
      if (!r || !(OPEN_SCORES as readonly number[]).includes(r.score)) return badRequest('Califica cada respuesta abierta con 0, 0.5 o 1 punto');
      g.score = r.score;
      g.feedback = r.feedback?.trim() || null;
    }
    attempt.status = 'approved';
    return HttpResponse.json(attemptReview(attempt));
  }),

  http.post(api('/teacher/quiz-attempts/:id/release'), ({ request, params }) => {
    const found = ownAttempt(request, String(params.id));
    if (isResponse(found)) return found;
    const { attempt } = found;
    if (attempt.status !== 'approved') return badRequest('Aprueba la calificación antes de publicarla');
    Object.assign(attempt, { status: 'released', released_at: nowS() });
    return HttpResponse.json(attemptReview(attempt));
  }),

  http.post(api('/teacher/quizzes/:id/approve-drafts'), ({ request, params }) => {
    const found = ownQuiz(request, String(params.id));
    if (isResponse(found)) return found;
    const drafts = db.attempts.filter((a) => a.quiz_id === found.id && a.status === 'draft');
    for (const a of drafts) {
      for (const g of a.open ?? []) {
        g.score = g.ai_score ?? 0;
        g.feedback = g.ai_feedback;
      }
      a.status = 'approved';
    }
    return HttpResponse.json({ approved: drafts.length });
  }),

  http.post(api('/teacher/quizzes/:id/release-approved'), ({ request, params }) => {
    const found = ownQuiz(request, String(params.id));
    if (isResponse(found)) return found;
    const approved = db.attempts.filter((a) => a.quiz_id === found.id && a.status === 'approved');
    for (const a of approved) Object.assign(a, { status: 'released', released_at: nowS() });
    return HttpResponse.json({ released: approved.length });
  }),

  http.delete(api('/teacher/quiz-attempts/:id'), ({ request, params }) => {
    const found = ownAttempt(request, String(params.id));
    if (isResponse(found)) return found;
    db.attempts = db.attempts.filter((a) => a.id !== found.attempt.id);
    return HttpResponse.json({ ok: true });
  }),

  http.get(api('/teacher/concepts'), ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    return HttpResponse.json(db.concepts.filter((c) => c.teacher_id === u.id));
  }),

  http.put(api('/teacher/concepts'), async ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const body = (await request.json()) as SetConceptsData;
    if (!db.classes.some((c) => c.teacher_ids.includes(u.id) && c.grade === body.grade && c.subject === body.subject)) return forbidden();
    const concepts = body.concepts.map((c) => c.trim()).filter(Boolean).slice(0, 20);
    const existing = db.concepts.find((c) => c.teacher_id === u.id && c.grade === body.grade && c.group_name === (body.groupName ?? null) && c.subject === body.subject);
    if (existing) existing.concepts = concepts;
    else db.concepts.push({ id: newId('kc'), teacher_id: u.id, grade: body.grade, group_name: body.groupName ?? null, subject: body.subject, concepts });
    return HttpResponse.json({ ok: true });
  }),
];
