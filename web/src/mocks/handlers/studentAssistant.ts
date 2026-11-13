import { http, HttpResponse } from 'msw';
import type { StudyKind } from '@shared/study/studyContract';
import { studySize } from '@shared/study/studyContract';
import type {
  StudentAssistantAction, StudentAssistantContext, StudentAssistantRequest, StudentAssistantTurn, StudentIntent,
} from '@shared/assistant/studentContract';
import type { CurriculumNode } from '@/api';
import { db } from '../db';
import { mockPrompts, type MockPrompt } from '../prompts';
import { appendDemoAssistantExchange, capFor } from './learning';
import { mockSourceFiles } from './files';
import { createMockStudyItem } from './study';
import { api, isResponse, latency, newId, nowS, requireRole } from './util';

/**
 * Mirrors backend/src/routes/studentAssistant.ts with a keyword resolver instead of a model.
 * A new turn answers 202 and finishes on its first poll, so the page's polling is exercised.
 * Each turn takes one prompt, given back on a refusal, and lands in the demo Monitor.
 */

/** `finished` is the action a turn ends with on its first poll. It lives on the record, so demo mode's saved db keeps it. */
type StoredTurn = StudentAssistantTurn & { studentId: string; finished?: StudentAssistantAction };

const OFF_TOPIC = /f[uú]tbol|videojuego|pel[ií]cula|novia|novio|tiktok|minecraft/i;
const HOMEWORK = /tarea|despej|resuelv|3x \+ 5|2x − 4|2x - 4|cu[aá]l es el valor de x/i;
const LIBRO = 'Saberes y pensamiento científico. Segundo grado';

const PISTA = '## Una pista para empezar\n\nNo te daré el resultado, pero sí el camino:\n\n- ¿Qué número está **sumando** a la $x$? ¿Cuál es la operación inversa?\n- Después de quitarlo, ¿qué número **multiplica** a la $x$?\n\nEjemplo distinto: en $2x + 3 = 11$, primero restas 3 y luego divides entre 2, así que $x = 4$. Ahora intenta tu ejercicio.';
const ANSWER = (topic: string) => `**${topic}** es un tema de tu libro.\n\n1. Lee la explicación de la sección y subraya las palabras clave.\n2. Revisa los ejemplos resueltos paso a paso.\n3. Intenta un ejercicio parecido y compara tu procedimiento.\n\nSi quieres, te hago tarjetas de repaso o un cuestionario de práctica.`;

function intentFor(message: string): StudentIntent {
  const text = message.toLowerCase();
  if (/^(abre|ábre|abrir|muestra|muéstrame|llévame|llevame|open)\b/.test(text)) {
    if (/tarjetas|estudio|plan|pr[aá]ctica/.test(text)) return 'open_study_item';
    if (/secci[oó]n|libro/.test(text)) return 'open_section';
    return 'open_work';
  }
  if (/agr[eé]ga|añade/.test(text)) return 'edit_study_item';
  if (/tarjetas|flashcards/.test(text)) return 'create_flashcards';
  if (/cuestionario de pr[aá]ctica|practicar|hazme preguntas/.test(text)) return 'create_practice_quiz';
  if (/plan de estudio|organ[ií]za/.test(text)) return 'create_study_plan';
  return 'answer';
}

const CREATE: Partial<Record<StudentIntent, StudyKind>> = { create_flashcards: 'flashcards', create_practice_quiz: 'practice_quiz', create_study_plan: 'study_plan' };
const AGENT: Record<StudentIntent, MockPrompt['agent']> = {
  answer: 'explica', open_work: 'busca', open_section: 'busca', open_study_item: 'busca',
  create_practice_quiz: 'planifica', create_flashcards: 'planifica', create_study_plan: 'planifica', edit_study_item: 'planifica',
};

const studentClasses = (studentId: string) => db.classes.filter(c => c.student_ids.includes(studentId) && c.is_active === 1);
const publicTurn = ({ studentId: _, finished: _finished, ...turn }: StoredTurn): StudentAssistantTurn => structuredClone(turn);
const settled = (turn: StudentAssistantTurn) => turn.status !== 'resolving' && turn.status !== 'executing';
const quota = (studentId: string) => ({ used: db.promptCounts[studentId] ?? 0, limit: capFor(studentId).daily });
const respond = (turn: StoredTurn) => HttpResponse.json({ turn: publicTurn(turn), quota: quota(turn.studentId) }, { status: settled(turn) ? 200 : 202 });
const fail = (status: number, errorCode: string, error: string, extra: Record<string, unknown> = {}) => HttpResponse.json({ error, errorCode, ...extra }, { status });

function sectionNode(studentId: string, sectionId: string) {
  for (const cls of studentClasses(studentId)) {
    for (const book of db.curriculum[cls.id]?.books ?? []) {
      for (const discipline of book.disciplines) {
        const node = discipline.units.flatMap((u): CurriculumNode[] => [u, ...u.children]).find(n => n.id === sectionId);
        if (node) return { node, subject: cls.subject };
      }
    }
  }
  return null;
}

function studentWork(studentId: string) {
  const classIds = studentClasses(studentId).map(c => c.id);
  return [
    ...db.assignments.filter(a => classIds.includes(a.class_id)).map(a => ({
      kind: 'assignment' as const, id: a.id, title: a.title, open: !db.submissions.some(s => s.assignment_id === a.id && s.student_id === studentId),
      stems: a.questions.map(q => q.text),
    })),
    ...db.quizzes.filter(q => classIds.includes(q.class_id)).map(q => ({
      kind: 'quiz' as const, id: q.id, title: q.title, open: !db.attempts.some(t => t.quiz_id === q.id && t.student_id === studentId && t.submitted_at),
      stems: q.questions.map(x => x.pregunta),
    })),
  ];
}

const words = (text: string) => text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^a-z0-9]+/).filter(w => w.length >= 4);
const STOP = new Set(['abre', 'abrir', 'muestra', 'muestrame', 'llevame', 'tarea', 'cuestionario', 'seccion', 'libro', 'tarjetas', 'estudio', 'sobre']);
function best<T extends { name: string }>(message: string, list: T[]): T | undefined {
  const terms = words(message).filter(w => !STOP.has(w));
  return list.map(item => ({ item, score: words(item.name).filter(w => terms.some(t => w.startsWith(t.slice(0, 5)))).length }))
    .filter(x => x.score > 0).sort((a, b) => b.score - a.score)[0]?.item;
}

/** Runs the turn's action the way the backend executors do. */
function execute(turn: StoredTurn, intent: StudentIntent, hint: boolean, fileText = ''): StudentAssistantAction {
  const ctx = turn.context;
  const topic = /tri[aá]ngulo/i.test(turn.message) ? 'Triángulos' : /fracci/i.test(turn.message) ? 'Fracciones y decimales' : /proporci/i.test(turn.message) ? 'Proporcionalidad directa' : /ecuaci/i.test(turn.message) ? 'Ecuaciones lineales' : null;
  const action: StudentAssistantAction = {
    id: newId('saction'), ordinal: 0, intent, status: 'completed', retryable: false,
    assumptions: { ...(ctx.subject ? { subject: ctx.subject } : {}), ...(ctx.sectionTitle && !topic ? { sectionTitle: ctx.sectionTitle } : {}), ...(topic ? { topic } : {}) },
  };
  const failed = (errorCode: string, errorParams?: Record<string, string>) => Object.assign(action, { status: 'failed', errorCode, ...(errorParams ? { errorParams } : {}) });
  const kind = CREATE[intent];
  if (kind) {
    const made = createMockStudyItem(turn.studentId, { kind, subject: ctx.subject, sectionId: topic ? undefined : ctx.sectionId, topic: topic ?? undefined });
    if ('status' in made) return failed(made.body.errorCode ?? 'generation_failed', made.body.errorParams);
    return Object.assign(action, { result: { resource: { type: 'study_item', kind, id: made.item.id }, title: made.item.title, size: studySize(made.item.kind, made.item.content) } });
  }
  if (intent === 'edit_study_item') {
    const item = [...db.studyItems].reverse().find(i => i.studentId === turn.studentId && i.kind !== 'study_plan');
    if (!item) return failed('resource_not_found');
    const n = Number(/(\d+)/.exec(turn.message)?.[1]) || 3;
    if (item.kind === 'flashcards') {
      item.content.cards.push(...Array.from({ length: n }, (_, i) => ({ front: `Tarjeta extra ${item.content.cards.length + i + 1}`, back: 'Repasa este concepto en tu libro.', sources: [] })));
    }
    item.revision += 1;
    item.updatedAt = nowS();
    return Object.assign(action, { assumptions: { ...action.assumptions, itemTitle: item.title }, result: { resource: { type: 'study_item', kind: item.kind, id: item.id }, title: item.title, size: studySize(item.kind, item.content), change: 'add', added: n } });
  }
  if (intent === 'open_study_item') {
    const items = db.studyItems.filter(i => i.studentId === turn.studentId).map(i => ({ ...i, name: i.title }));
    const found = best(turn.message, items) ?? items[items.length - 1];
    if (!found) return failed('resource_not_found');
    return Object.assign(action, { result: { resource: { type: 'study_item', kind: found.kind, id: found.id }, title: found.title } });
  }
  if (intent === 'open_work') {
    const work = studentWork(turn.studentId).map(w => ({ ...w, name: w.title }));
    const found = (ctx.workId ? work.find(w => w.id === ctx.workId) : undefined) ?? best(turn.message, work);
    if (!found) return failed('resource_not_found');
    return Object.assign(action, { result: { resource: { type: 'student_work', kind: found.kind, id: found.id }, title: found.title } });
  }
  if (intent === 'open_section') {
    const nodes = studentClasses(turn.studentId).flatMap(cls => (db.curriculum[cls.id]?.books ?? []).flatMap(b => b.disciplines.flatMap(d => d.units.flatMap(u => [u, ...u.children])))
      .map(node => ({ node, subject: cls.subject, name: node.title })));
    const found = best(turn.message, nodes) ?? (ctx.sectionId ? nodes.find(n => n.node.id === ctx.sectionId) : undefined);
    if (!found) return failed('resource_not_found');
    return Object.assign(action, { result: { resource: { type: 'textbook_section', subject: found.subject, id: found.node.id }, title: found.node.title } });
  }
  if (turn.files?.length && !hint) {
    return Object.assign(action, {
      assumptions: { ...action.assumptions, files: turn.files.map(f => f.filename) },
      result: { answer: { text: `Según tu archivo: ${fileText.slice(0, 200)}`, sources: turn.files.map(f => ({ libro: f.filename, pagina: null })), mode: 'respuesta' } },
    });
  }
  return Object.assign(action, {
    result: { answer: hint
      ? { text: PISTA, sources: [], mode: 'pista' }
      : { text: ANSWER(topic ?? ctx.sectionTitle ?? 'Este tema'), sources: [{ libro: LIBRO, pagina: 80 }], mode: 'respuesta' } },
  });
}

export const studentAssistantHandlers = [
  http.post(api('/student/assistant'), async ({ request }) => {
    const u = requireRole(request, 'estudiante');
    if (isResponse(u)) return u;
    await latency();
    const body = await request.json().catch(() => null) as StudentAssistantRequest | null;
    if (!body?.clientMessageId || !body.chatId || !body.message?.trim() || body.message.length > 2000) return fail(400, 'assistant_invalid', 'Mensaje inválido');
    const existing = db.studentTurns.find(t => t.studentId === u.id && t.clientMessageId === body.clientMessageId);
    if (existing) return respond(existing);

    // The chip and the work page are checked against the student before anything runs.
    const subjects = studentClasses(u.id).map(c => c.subject);
    if (body.subject && !subjects.includes(body.subject)) return fail(404, 'subject_not_found', 'Materia no encontrada');
    const section = body.sectionId ? sectionNode(u.id, body.sectionId) : null;
    if (body.sectionId && !section) return fail(404, 'section_not_found', 'Sección no encontrada');
    const workId = /^work:(.+)$/.exec(body.contextKey ?? '')?.[1];
    if (body.contextKey && (typeof body.contextKey !== 'string' || body.contextKey.length > 200)) return fail(400, 'assistant_invalid', 'Contexto inválido');
    if (body.fileIds !== undefined && (!Array.isArray(body.fileIds) || body.fileIds.length > 3)) return fail(400, 'assistant_invalid', 'Archivos inválidos');
    const attached = mockSourceFiles(u.id, [...new Set(body.fileIds ?? [])]);
    if (attached.missing.length) return fail(404, 'file_not_found', 'Archivo no encontrado');
    const work = studentWork(u.id);
    if (workId && !work.some(w => w.id === workId)) return fail(404, 'work_not_found', 'Trabajo no encontrado');
    const cap = capFor(u.id);
    const used = db.promptCounts[u.id] ?? 0;
    if (used >= cap.daily) return fail(429, 'daily_limit', `Alcanzaste el límite diario de ${cap.daily} consultas. Intenta mañana.`, { limitReached: true });

    const subject = body.subject ?? section?.subject;
    const context: StudentAssistantContext = {
      ...(subject ? { subject } : {}), ...(section ? { sectionId: section.node.id, sectionTitle: section.node.title } : {}), ...(workId ? { workId } : {}),
      ...(body.contextKey ? { contextKey: body.contextKey } : {}),
    };
    const turn: StoredTurn = {
      id: newId('sturn'), studentId: u.id, chatId: body.chatId, clientMessageId: body.clientMessageId, message: body.message.trim(),
      status: 'executing', actions: [], context, createdAt: nowS(),
      ...(attached.files.length ? { files: attached.files.map(({ id, filename }) => ({ id, filename })) } : {}),
    };
    const fileText = attached.files.map(f => f.text).join('\n');
    let reply = body.language === 'en' ? 'Working on it.' : 'Trabajando en ello.';
    if (OFF_TOPIC.test(turn.message)) {
      // A refusal costs nothing.
      Object.assign(turn, { status: 'failed', errorCode: 'out_of_scope' });
      reply = 'Puedo ayudarte con preguntas educativas y a estudiar. Haz una pregunta de aprendizaje o elige una sección del libro. No se utilizó ninguna consulta.';
    } else {
      const intent = intentFor(turn.message);
      const openStems = work.filter(w => w.open).flatMap(w => w.stems.map(s => s.toLowerCase()));
      // A photo of open homework is hints only, like a message that asks it.
      const asked = `${turn.message}\n${fileText}`.toLowerCase();
      const hint = intent === 'answer' && (HOMEWORK.test(turn.message) || (!!workId && work.some(w => w.id === workId && w.open)) || openStems.some(s => asked.includes(s.slice(0, 30))));
      const action = execute(turn, intent, hint, fileText);
      // Pending until the first poll, like a turn past the backend's inline budget.
      turn.actions.push({ ...action, status: 'processing', result: undefined, errorCode: undefined });
      turn.finished = action;
      db.promptCounts[u.id] = used + 1;
      mockPrompts.unshift({
        id: newId('p'), student_id: u.id, agent: AGENT[intent], subject: subject ?? section?.subject ?? subjects[0] ?? '', unit: context.sectionTitle ?? action.assumptions.topic ?? '',
        prompt: `${turn.message.slice(0, 480)}${attached.files.length ? ' [archivo]' : ''}`, response_preview: action.result?.answer?.text.slice(0, 300) ?? '', created_at: nowS(), bloom: 'understand',
      });
    }
    db.studentTurns.push(turn);
    appendDemoAssistantExchange(u.id, body.chatId, { prompt: turn.message, reply, turnId: turn.id, meta: {
      ...(subject ? { subject } : {}), ...(section ? { sectionId: section.node.id } : {}), ...(body.contextKey ? { contextKey: body.contextKey } : {}),
    } });
    return respond(turn);
  }),

  http.get(api('/student/assistant/turns'), async ({ request }) => {
    const u = requireRole(request, 'estudiante');
    if (isResponse(u)) return u;
    const chatId = new URL(request.url).searchParams.get('chatId');
    const turns = db.studentTurns.filter(t => t.studentId === u.id && t.chatId === chatId);
    turns.forEach(finish);
    return HttpResponse.json({ turns: turns.map(publicTurn) });
  }),

  http.get(api('/student/assistant/turns/:id'), async ({ request, params }) => {
    const u = requireRole(request, 'estudiante');
    if (isResponse(u)) return u;
    const turn = db.studentTurns.find(t => t.studentId === u.id && t.id === params.id);
    if (!turn) return fail(404, 'turn_not_found', 'No encontrado');
    finish(turn);
    return respond(turn);
  }),

  http.post(api('/student/assistant/turns/:id/retry'), async ({ request, params }) => {
    const u = requireRole(request, 'estudiante');
    if (isResponse(u)) return u;
    const turn = db.studentTurns.find(t => t.studentId === u.id && t.id === params.id);
    if (!turn) return fail(404, 'turn_not_found', 'No encontrado');
    return respond(turn);
  }),
];

/** The first poll finishes the turn with the action computed when it was sent. */
function finish(turn: StoredTurn) {
  const done = turn.finished;
  if (turn.status !== 'executing' || !done) return;
  turn.actions = [done];
  delete turn.finished;
  turn.status = 'done';
}
