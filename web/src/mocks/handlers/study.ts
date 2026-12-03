import { http, HttpResponse } from 'msw';
import {
  STUDY_LIMITS, isStudyKind, parseStudyContent, scoreStudyAttempt, studySize,
  type PracticeQuestion, type StudyContent, type StudyItem, type StudyItemSummary, type StudyKind, type StudyLink, type StudyPlanDay, type StudySource,
} from '@shared/study/studyContract';
import type { CurriculumNode } from '@/api';
import type { MockStudyItem } from '../db';
import { db } from '../db';
import { capFor } from './learning';
import { api, isResponse, latency, newId, nowS, requireRole } from './util';

/** Mirrors backend/src/routes/studentStudy.ts and services/studyItems.ts. Generation is canned. */

const fail = (status: number, errorCode: string, error: string, item?: MockStudyItem) =>
  HttpResponse.json({ error, errorCode, ...(item ? { item: publicItem(item) } : {}) }, { status });

export function publicItem({ studentId: _, ...item }: MockStudyItem): StudyItem {
  return structuredClone(item) as StudyItem;
}

function summary(item: MockStudyItem): StudyItemSummary {
  const { content, ...rest } = publicItem(item);
  return { ...rest, size: studySize(rest.kind, content) };
}

const find = (studentId: string, id: string) => db.studyItems.find(i => i.id === id && i.studentId === studentId);
const studentClasses = (studentId: string) => db.classes.filter(c => c.student_ids.includes(studentId) && c.is_active === 1);
const normalize = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function sectionOf(classId: string, sectionId: string) {
  for (const book of db.curriculum[classId]?.books ?? []) {
    for (const discipline of book.disciplines) {
      const nodes: CurriculumNode[] = discipline.units.flatMap(u => [u, ...u.children]);
      const index = nodes.findIndex(n => n.id === sectionId);
      if (index >= 0) return { node: nodes[index]!, book: book.title, following: nodes.slice(index + 1, index + 4) };
    }
  }
  return null;
}

/** Titles and due dates of the student's open work in a subject, like loadOpenDeadlines. */
function openWork(studentId: string, subject: string): Array<{ kind: 'quiz' | 'assignment'; id: string; title: string; dueAt: number | null; stems: string[] }> {
  const classIds = studentClasses(studentId).filter(c => c.subject === subject).map(c => c.id);
  return [
    ...db.assignments
      .filter(a => classIds.includes(a.class_id) && !db.submissions.some(s => s.assignment_id === a.id && s.student_id === studentId))
      .map(a => ({ kind: 'assignment' as const, id: a.id, title: a.title, dueAt: a.due_at, stems: a.questions.map(q => q.text) })),
    ...db.quizzes
      .filter(q => classIds.includes(q.class_id) && !db.attempts.some(t => t.quiz_id === q.id && t.student_id === studentId && t.submitted_at))
      .map(q => ({ kind: 'quiz' as const, id: q.id, title: q.title, dueAt: null, stems: q.questions.map(x => x.pregunta) })),
  ];
}

/** Canned practice; the first two are the demo's open questions, which the guard must drop. */
function practiceBank(source: StudySource): PracticeQuestion[] {
  const q = (question: string, options: string[], answer: string, explanation: string): PracticeQuestion => ({ question, options, answer, explanation, sources: [source] });
  return [
    q('¿Cuál es el valor de x en x + 7 = 12?', ['x = 4', 'x = 5', 'x = 19', 'x = 7'], 'x = 5', 'Resta 7 en ambos lados.'),
    q('¿Cuál es el valor de x en 3x + 5 = 20?', ['x = 3', 'x = 5', 'x = 15', 'x = 25'], 'x = 5', 'Resta 5 y divide entre 3.'),
    q('Si 4x = 28, ¿cuánto vale x?', ['x = 7', 'x = 24', 'x = 32', 'x = 4'], 'x = 7', 'Divide 28 entre 4.'),
    q('¿Qué operación deshace una suma?', ['La resta', 'La multiplicación', 'La división', 'La potencia'], 'La resta', 'La resta es la operación inversa de la suma.'),
    q('Si 2x − 4 = 10, ¿cuánto vale x?', ['x = 3', 'x = 7', 'x = 14', 'x = 12'], 'x = 7', 'Suma 4 en ambos lados y divide entre 2.'),
    q('¿Qué es una ecuación?', ['Una igualdad con una incógnita', 'Una suma', 'Una gráfica', 'Una fracción'], 'Una igualdad con una incógnita', 'Tiene un signo igual y al menos un valor desconocido.'),
    q('Si x − 9 = 3, ¿cuánto vale x?', ['x = 6', 'x = 12', 'x = 27', 'x = 3'], 'x = 12', 'Suma 9 en ambos lados.'),
  ];
}

function generate(kind: StudyKind, topic: string, subject: string, source: StudySource, links: StudyLink[], stems: Set<string>): { title: string; content: StudyContent } | null {
  if (kind === 'practice_quiz') {
    const questions = practiceBank(source).filter(q => !stems.has(normalize(q.question))).slice(0, 5);
    return questions.length ? { title: topic, content: { version: 1, topic, questions } } : null;
  }
  if (kind === 'flashcards') {
    const card = (front: string, back: string) => ({ front, back, sources: [source] });
    return {
      title: topic,
      content: {
        version: 1,
        topic,
        cards: [
          card(`¿De qué trata «${topic}»?`, `Es uno de los temas de ${subject} en tu libro de texto.`),
          card('¿Qué palabra clave debes recordar?', 'La que tu libro marca en negritas al inicio de la sección.'),
          card('¿Cómo compruebas que entendiste?', 'Explica el tema con tus palabras y resuelve un ejemplo del libro.'),
          card('¿Qué error es común en este tema?', 'Saltarse pasos. Escribe cada paso aunque parezca obvio.'),
          card('¿Dónde encuentras ejemplos?', 'En los ejercicios resueltos de la sección del libro.'),
        ],
      },
    };
  }
  const day = (n: number, tasks: StudyPlanDay['tasks']): StudyPlanDay => ({ day: n, date: new Date((nowS() + (n - 1) * 86_400) * 1000).toISOString().slice(0, 10), tasks });
  const [first, ...rest] = links;
  const days: StudyPlanDay[] = [
    day(1, [{ text: `Lee la sección de ${topic} y anota las ideas clave.`, done: false, ...(first ? { link: first } : {}) }, { text: 'Haz un resumen de media página en tu cuaderno.', done: false }]),
    day(2, [{ text: 'Resuelve los ejercicios del libro.', done: false, ...(rest[0] ? { link: rest[0] } : {}) }]),
    day(3, [{ text: 'Avanza con tus pendientes.', done: false, ...(rest[1] ? { link: rest[1] } : {}) }, { text: 'Repasa con tarjetas lo que más te costó.', done: false }]),
  ];
  return { title: `Plan: ${topic}`, content: { version: 1, goal: `Dominar ${topic.toLowerCase()} con ayuda del libro.`, days } };
}

export type MockStudyResult = { item: MockStudyItem } | { status: number; body: { error: string; errorCode?: string; errorParams?: Record<string, string> } };

/**
 * Makes an item the way POST /student/study and the student assistant both do, without
 * touching the quota. Errors come back as the status and body the backend would send.
 */
export function createMockStudyItem(studentId: string, input: { kind: unknown; subject: unknown; sectionId?: unknown; topic?: unknown }): MockStudyResult {
  const failure = (status: number, errorCode: string, error: string): MockStudyResult => ({ status, body: { error, errorCode } });
  if (!isStudyKind(input.kind)) return failure(400, 'study_invalid', 'Elige qué quieres crear');
  const cls = studentClasses(studentId).find(c => c.subject === input.subject);
  if (!cls) return failure(404, 'study_subject_not_found', 'No encontramos esa materia');
  const section = typeof input.sectionId === 'string' && input.sectionId ? sectionOf(cls.id, input.sectionId) : null;
  if (input.sectionId && !section) return failure(404, 'study_section_not_found', 'No encontramos esa sección del libro');
  const topic = (typeof input.topic === 'string' ? input.topic.trim().slice(0, STUDY_LIMITS.topicChars) : '') || section?.node.title || '';
  if (!topic) return failure(400, 'study_topic_required', 'Elige una sección o escribe un tema');
  // Topics outside the book are refused like the backend's index check.
  if (/cripto|blockchain|f[uú]tbol/i.test(topic)) {
    return { status: 422, body: { error: `"${topic}" no está en el índice del libro de ${cls.subject}. Elige un tema de la lista.`, errorCode: 'book_topic_not_in_index', errorParams: { topic, subject: cls.subject } } };
  }
  const book = section?.book ?? db.curriculum[cls.id]?.books[0]?.title ?? 'Libro de texto';
  const source: StudySource = { chunkId: `mock-${section?.node.id ?? cls.id}`, libro: book, materia: cls.subject, pagina: section?.node.pageStart ?? null, excerpt: `${topic}: explicación y ejemplos del libro de texto.` };
  const work = openWork(studentId, cls.subject);
  const links: StudyLink[] = [
    ...(section ? [section.node, ...section.following].map(n => ({ type: 'textbook_section' as const, subject: cls.subject, id: n.id, title: n.title })) : []).slice(0, 1),
    ...work.map(w => ({ type: 'student_work' as const, kind: w.kind, id: w.id, title: w.title, dueAt: w.dueAt })),
  ];
  const generated = generate(input.kind, topic, cls.subject, source, links, new Set(work.flatMap(w => w.stems.map(normalize))));
  if (!generated) return { status: 422, body: { error: 'No se pudieron generar preguntas válidas desde el libro. Prueba otro tema o regenera.' } };
  const time = nowS();
  const item = {
    id: newId('st'), studentId, kind: input.kind, subject: cls.subject, sectionId: section?.node.id ?? null,
    title: generated.title.slice(0, STUDY_LIMITS.titleChars), revision: 1, content: generated.content, lastAttempt: null, createdAt: time, updatedAt: time,
  } as MockStudyItem;
  db.studyItems.push(item);
  return { item };
}

export const studyHandlers = [
  http.post(api('/student/study'), async ({ request }) => {
    const u = requireRole(request, 'estudiante');
    if (isResponse(u)) return u;
    const body = await request.json().catch(() => null) as { kind?: unknown; subject?: unknown; sectionId?: unknown; topic?: unknown } | null;
    // Invalid requests never reach the quota, like the backend's validation before reserving.
    const probe = { kind: body?.kind, subject: body?.subject, sectionId: body?.sectionId, topic: body?.topic };
    if (!isStudyKind(probe.kind) || !studentClasses(u.id).some(c => c.subject === probe.subject)) {
      const result = createMockStudyItem(u.id, probe);
      if ('status' in result) return HttpResponse.json(result.body, { status: result.status });
    }
    const cap = capFor(u.id);
    const used = db.promptCounts[u.id] ?? 0;
    if (used >= cap.daily) return HttpResponse.json({ error: `Alcanzaste el límite diario de ${cap.daily} consultas. Intenta mañana.`, limitReached: true }, { status: 429 });
    await latency(1200);
    const result = createMockStudyItem(u.id, probe);
    if ('status' in result) return HttpResponse.json(result.body, { status: result.status });
    db.promptCounts[u.id] = used + 1;
    return HttpResponse.json({ item: publicItem(result.item), promptsUsedToday: used + 1, dailyLimit: cap.daily }, { status: 201 });
  }),

  http.get(api('/student/study'), async ({ request }) => {
    const u = requireRole(request, 'estudiante');
    if (isResponse(u)) return u;
    await latency(200);
    const subject = new URL(request.url).searchParams.get('subject');
    const items = db.studyItems
      .filter(i => i.studentId === u.id && (!subject || i.subject === subject))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 100);
    return HttpResponse.json({ items: items.map(summary) });
  }),

  http.get(api('/student/study/:id'), async ({ request, params }) => {
    const u = requireRole(request, 'estudiante');
    if (isResponse(u)) return u;
    await latency(200);
    const item = find(u.id, String(params.id));
    return item ? HttpResponse.json(publicItem(item)) : fail(404, 'study_not_found', 'No encontramos ese material de estudio');
  }),

  http.put(api('/student/study/:id'), async ({ request, params }) => {
    const u = requireRole(request, 'estudiante');
    if (isResponse(u)) return u;
    const item = find(u.id, String(params.id));
    if (!item) return fail(404, 'study_not_found', 'No encontramos ese material de estudio');
    const body = await request.json().catch(() => null) as { revision?: unknown; content?: unknown; title?: unknown } | null;
    const content = parseStudyContent(item.kind, body?.content);
    const title = body?.title === undefined ? item.title : typeof body.title === 'string' ? body.title.trim() : '';
    if (!content || !Number.isInteger(body?.revision) || !title || title.length > STUDY_LIMITS.titleChars) {
      return fail(400, 'study_invalid', 'Contenido de estudio inválido');
    }
    if (body?.revision !== item.revision) return fail(409, 'study_changed', 'Este material cambió en otra pestaña', item);
    Object.assign(item, { content, title, revision: item.revision + 1, updatedAt: nowS() });
    return HttpResponse.json(publicItem(item));
  }),

  http.post(api('/student/study/:id/attempt'), async ({ request, params }) => {
    const u = requireRole(request, 'estudiante');
    if (isResponse(u)) return u;
    const item = find(u.id, String(params.id));
    if (!item) return fail(404, 'study_not_found', 'No encontramos ese material de estudio');
    if (item.kind === 'study_plan') return fail(400, 'study_attempt_unsupported', 'Los planes de estudio no tienen intentos');
    const scored = scoreStudyAttempt(item, await request.json().catch(() => null));
    if (!scored) return fail(400, 'study_attempt_invalid', 'Intento inválido');
    const time = nowS();
    Object.assign(item, { lastAttempt: { ...scored, submittedAt: time }, updatedAt: time });
    return HttpResponse.json(publicItem(item));
  }),

  http.post(api('/student/study/:id/hide'), async ({ request, params }) => {
    const u = requireRole(request, 'estudiante');
    if (isResponse(u)) return u;
    const index = db.studyItems.findIndex(i => i.id === String(params.id) && i.studentId === u.id);
    if (index < 0) return fail(404, 'study_not_found', 'No encontramos ese material de estudio');
    db.studyItems.splice(index, 1);
    return HttpResponse.json({ id: String(params.id), hidden: true });
  }),
];
