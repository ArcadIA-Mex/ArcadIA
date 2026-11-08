import { http, HttpResponse } from 'msw';
import type { AssistantAction, AssistantIntent, AssistantRequest, AssistantTurn, EditableRef, ResourceRef } from '@shared/assistant/contract';
import type { DraftContent, DraftKind, QuizDraftContent } from '@shared/assessments/draftContract';
import { classLabel } from '@shared/classes/classLabel';
import { db, type MockLesson } from '../db';
import { mockSourceFiles } from './files';
import { appendDemoAssistantExchange } from './learning';
import { cannedContent } from './lessons';
import { api, isResponse, latency, newId, nowS, requireRole } from './util';

/**
 * Mirrors backend/src/routes/teacher/assistant.ts with a keyword resolver instead of a model.
 * A new turn answers 202 and finishes on its first poll, so the page's polling is exercised.
 */

type StoredTurn = AssistantTurn & { teacherId: string };

const QUESTIONS: QuizDraftContent['questions'] = [
  { pregunta: '¿Cuánto suman los ángulos interiores de un triángulo?', opciones: ['90°', '180°', '270°', '360°'], respuesta: '180°', explicacion: 'Siempre suman 180°.' },
  { pregunta: '¿Cómo se llama un triángulo con tres lados iguales?', opciones: ['Escaleno', 'Isósceles', 'Equilátero', 'Rectángulo'], respuesta: 'Equilátero', explicacion: 'Sus tres lados miden lo mismo.' },
  { pregunta: 'Si dos ángulos de un triángulo miden 50° y 60°, ¿cuánto mide el tercero?', opciones: ['50°', '60°', '70°', '80°'], respuesta: '70°', explicacion: '180° − 50° − 60° = 70°.' },
];
const EXTRA_QUESTIONS: QuizDraftContent['questions'] = [
  { pregunta: '¿Cuánto mide cada ángulo de un triángulo equilátero?', opciones: ['45°', '60°', '75°', '90°'], respuesta: '60°', explicacion: '180° ÷ 3 = 60°.' },
  { pregunta: '¿Cuántos ángulos rectos puede tener un triángulo?', opciones: ['Ninguno', 'Uno', 'Dos', 'Tres'], respuesta: 'Uno', explicacion: 'Dos ángulos rectos ya suman 180°.' },
];

function intentFor(message: string): AssistantIntent | 'clarify' {
  const text = message.toLowerCase();
  if (/^(abre|ábre|abrir|muestra|muéstrame|open)\b/.test(text)) return 'open_resource';
  if (/(agr[eé]ga|añade|hazl[oa]|cámbia|cambia|quita|más corto|más difícil)/.test(text)) return 'edit_resource';
  if (/plan de clase|planeaci|lesson plan/.test(text)) return 'create_lesson_plan';
  if (/actividad/.test(text)) return 'clarify';
  if (/presentaci|diapositiva|slides/.test(text)) return 'create_presentation';
  if (/cuestionario|quiz/.test(text)) return 'create_quiz';
  if (/tarea|assignment/.test(text)) return 'create_assignment';
  return 'answer';
}

const NEEDS_CLASS = new Set<AssistantIntent | 'clarify'>(['create_quiz', 'create_assignment', 'create_lesson_plan']);

const publicTurn = ({ teacherId: _, ...turn }: StoredTurn): AssistantTurn => structuredClone(turn);
const settled = (turn: AssistantTurn) => turn.status !== 'resolving' && turn.status !== 'executing';
const respond = (turn: StoredTurn) => HttpResponse.json({ turn: publicTurn(turn) }, { status: settled(turn) ? 200 : 202 });

/** The newest draft or lesson plan an earlier turn of this chat made, like the backend's R1. */
function madeInChat(turn: StoredTurn): EditableRef | null {
  const earlier = db.assistantTurns.filter(t => t.teacherId === turn.teacherId && t.chatId === turn.chatId && t.id !== turn.id).reverse();
  for (const t of earlier) {
    for (const action of [...t.actions].reverse()) {
      const ref = action.status === 'completed' ? action.result?.resource : undefined;
      if (ref?.type === 'assessment_draft' || ref?.type === 'lesson_plan') return ref;
    }
  }
  return null;
}

const words = (text: string) => text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^a-z0-9]+/).filter(w => w.length >= 4);
const STOP = new Set(['abre', 'abrir', 'muestra', 'muestrame', 'cuestionario', 'tarea', 'plan', 'clase', 'sobre']);

/** The teacher's resource whose title shares the most words with the request, newest first. */
function findResource(teacherId: string, message: string): { resource: ResourceRef; title: string } | null {
  const wanted = words(message).filter(w => !STOP.has(w));
  const candidates: Array<{ resource: ResourceRef; title: string; time: number }> = [
    ...db.drafts.filter(d => d.teacherId === teacherId && d.status === 'draft').map(d => ({ resource: { type: 'assessment_draft' as const, kind: d.kind, id: d.id }, title: d.title, time: d.updatedAt })),
    ...db.lessons.filter(l => l.teacherId === teacherId).map(l => ({ resource: { type: 'lesson_plan' as const, id: l.id }, title: l.title, time: l.updatedAt })),
    ...db.quizzes.filter(q => q.teacher_id === teacherId).map(q => ({ resource: { type: 'quiz' as const, id: q.id }, title: q.title, time: q.created_at })),
    ...db.assignments.filter(a => a.teacher_id === teacherId).map(a => ({ resource: { type: 'assignment' as const, id: a.id }, title: a.title, time: a.created_at })),
  ];
  const kind = /plan/.test(message.toLowerCase()) ? 'lesson_plan' : /cuestionario|quiz/.test(message.toLowerCase()) ? 'quiz' : /tarea/.test(message.toLowerCase()) ? 'task' : null;
  const ofKind = candidates.filter(c => !kind || (kind === 'lesson_plan' ? c.resource.type === 'lesson_plan'
    : kind === 'quiz' ? c.resource.type === 'quiz' || (c.resource.type === 'assessment_draft' && c.resource.kind === 'cuestionario')
    : c.resource.type === 'assignment' || (c.resource.type === 'assessment_draft' && c.resource.kind === 'tarea')));
  const scored = ofKind.map(c => ({ c, score: wanted.filter(w => words(c.title).includes(w)).length }))
    .filter(({ score }) => !wanted.length || score > 0)
    .sort((a, b) => b.score - a.score || b.c.time - a.c.time);
  return scored[0] ? { resource: scored[0].c.resource, title: scored[0].c.title } : null;
}

/** Runs the pending actions the way the backend executors do: drafts and lesson plans only, never published. */
function finish(turn: StoredTurn) {
  if (turn.status !== 'executing') return;
  const files = turn.files ?? [];
  const fileIds = files.map(f => f.id);
  for (const action of turn.actions) {
    if (action.status !== 'processing') continue;
    const topic = action.assumptions.topic ?? 'Triángulos';
    const time = nowS();
    if (action.intent === 'create_quiz' || action.intent === 'create_assignment') {
      const kind: DraftKind = action.intent === 'create_quiz' ? 'cuestionario' : 'tarea';
      const title = kind === 'cuestionario' ? `Cuestionario: ${topic}` : `Tarea: ${topic}`;
      const generation = { topic, ...(fileIds.length ? { fileIds } : {}) };
      const content: DraftContent = kind === 'cuestionario'
        ? { version: 1 as const, title, questions: QUESTIONS, timeLimitMinutes: null, generation }
        : {
          version: 1 as const, title, instructions: 'Responde cada pregunta con tus palabras.', assignmentType: 'qa' as const, maxScore: 100, dueAt: null, unitId: null,
          questions: QUESTIONS.map(q => ({ type: 'open' as const, text: q.pregunta, points: 10 })), fuentes: [], generation,
        };
      const draft = {
        id: newId('draft'), teacherId: turn.teacherId, kind, classId: action.assumptions.classId!, status: 'draft' as const, origin: 'assistant' as const,
        revision: 1, title, content, createdAt: time, updatedAt: time, published: null,
      };
      db.drafts.push(draft);
      Object.assign(action, { status: 'completed', result: { resource: { type: 'assessment_draft', kind, id: draft.id }, title, questionCount: QUESTIONS.length, ...(files.length ? { books: files.map(f => f.filename) } : {}) } });
    } else if (action.intent === 'create_lesson_plan') {
      const cls = db.classes.find(c => c.id === action.assumptions.classId)!;
      const minutes = action.assumptions.minutes ?? 50;
      const book = files[0]?.filename ?? db.curriculum[cls.id]?.books[0]?.title ?? null;
      const source = book ? { ...(files[0] ? { fileId: files[0].id } : { chunkId: `mock-${cls.id}` }), libro: book, materia: cls.subject, pagina: null, excerpt: `${topic}: explicación y ejemplos.` } : null;
      const lesson: MockLesson = {
        id: newId('l'), teacherId: turn.teacherId, classId: cls.id, grade: cls.grade, groupName: cls.group_name, subject: cls.subject,
        title: topic, topic, unitId: null, minutes, lessonDate: null, revision: 1, content: cannedContent(topic, minutes, source), createdAt: time, updatedAt: time,
      };
      db.lessons.push(lesson);
      Object.assign(action, { status: 'completed', result: { resource: { type: 'lesson_plan', id: lesson.id }, title: lesson.title, minutes, ...(book ? { books: [book] } : {}) } });
    } else if (action.intent === 'edit_resource') {
      const ref = madeInChat(turn);
      const draft = ref?.type === 'assessment_draft' ? db.drafts.find(d => d.id === ref.id && d.teacherId === turn.teacherId && d.status === 'draft') : undefined;
      const lesson = ref?.type === 'lesson_plan' ? db.lessons.find(l => l.id === ref.id && l.teacherId === turn.teacherId) : undefined;
      if (draft && draft.content.version === 1 && 'timeLimitMinutes' in draft.content) {
        const added = EXTRA_QUESTIONS.filter(q => !draft.content.questions.some(existing => 'pregunta' in existing && existing.pregunta === q.pregunta));
        draft.content = { ...draft.content, questions: [...draft.content.questions as QuizDraftContent['questions'], ...added] };
        Object.assign(draft, { revision: draft.revision + 1, updatedAt: time });
        Object.assign(action, { status: 'completed', assumptions: { ...action.assumptions, resourceTitle: draft.title },
          result: { resource: ref, title: draft.title, questionCount: draft.content.questions.length, change: 'add_questions', added: added.length } });
      } else if (lesson) {
        Object.assign(lesson, { revision: lesson.revision + 1, updatedAt: time, content: cannedContent(lesson.topic, lesson.minutes, lesson.content.sections.desarrollo.fuentes[0] ?? null) });
        Object.assign(action, { status: 'completed', assumptions: { ...action.assumptions, resourceTitle: lesson.title },
          result: { resource: ref, title: lesson.title, minutes: lesson.minutes, change: 'rewrite' } });
      } else {
        Object.assign(action, { status: 'failed', errorCode: 'resource_not_found', retryable: false });
      }
    } else if (action.intent === 'open_resource') {
      const found = findResource(turn.teacherId, turn.message);
      if (found) Object.assign(action, { status: 'completed', result: found });
      else Object.assign(action, { status: 'failed', errorCode: 'resource_not_found', retryable: false });
    } else if (action.intent === 'answer') {
      const sources = files.map(f => ({ libro: f.filename, pagina: null }));
      Object.assign(action, { status: 'completed', result: { answer: { text: 'Puedes empezar con un ejemplo cotidiano y después mostrar la regla del libro.', sources } } });
    }
  }
  turn.status = 'done';
}

export const assistantHandlers = [
  http.post(api('/teacher/assistant'), async ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    await latency();
    const body = await request.json().catch(() => null) as AssistantRequest | null;
    if (!body?.clientMessageId || !body.chatId || !body.message?.trim()) return HttpResponse.json({ error: 'Mensaje inválido', errorCode: 'assistant_invalid' }, { status: 400 });
    if (body.fileIds !== undefined && (!Array.isArray(body.fileIds) || body.fileIds.length > 10)) {
      return HttpResponse.json({ error: 'Archivos inválidos', errorCode: 'assistant_invalid' }, { status: 400 });
    }
    const existing = db.assistantTurns.find(t => t.teacherId === u.id && t.clientMessageId === body.clientMessageId);
    if (existing) return respond(existing);
    const classes = db.classes.filter(c => c.teacher_ids.includes(u.id) && c.is_active === 1);
    if (body.classId && !classes.some(c => c.id === body.classId)) return HttpResponse.json({ error: 'Clase no encontrada', errorCode: 'class_not_found' }, { status: 404 });
    // Someone else's file, or one that isn't ready, is a 404 before anything runs.
    const attached = mockSourceFiles(u.id, [...new Set(body.fileIds ?? [])]);
    if (attached.missing.length) return HttpResponse.json({ error: 'Archivo no encontrado', errorCode: 'file_not_found' }, { status: 404 });
    const files = attached.files.map(({ id, filename }) => ({ id, filename }));
    const label = (c: typeof classes[number]) => classLabel(c);
    const turn: StoredTurn = {
      id: newId('turn'), teacherId: u.id, chatId: body.chatId, clientMessageId: body.clientMessageId, message: body.message.trim(),
      status: 'executing', actions: [], ...(files.length ? { files } : {}), createdAt: nowS(),
    };
    const intent = intentFor(body.message);
    const cls = classes.find(c => c.id === body.classId) ?? (classes.length === 1 ? classes[0] : undefined);
    if (intent === 'clarify') {
      Object.assign(turn, { status: 'clarify', clarification: { question: '¿Quieres una tarea o un cuestionario?', options: ['Tarea', 'Cuestionario'] } });
    } else if (NEEDS_CLASS.has(intent) && !cls) {
      Object.assign(turn, { status: 'clarify', clarification: { code: 'class_required', question: '¿Para qué clase?', options: classes.slice(0, 4).map(label) } });
    } else if (intent === 'edit_resource' && !madeInChat(turn)) {
      Object.assign(turn, { status: 'clarify', clarification: { code: 'resource_required', question: '¿Cuál quieres cambiar?', options: [] } });
    } else {
      const minutes = Number(/(\d{2,3})\s*min/.exec(body.message)?.[1]) || undefined;
      const topic = /tri[aá]ngulo/i.test(body.message) ? 'Triángulos' : /fracci/i.test(body.message) ? 'Fracciones' : body.message.slice(0, 60);
      const action: AssistantAction = {
        id: newId('action'), ordinal: 0, intent, status: intent === 'create_presentation' ? 'unavailable' : 'processing', retryable: false,
        assumptions: {
          ...(cls && intent !== 'open_resource' && intent !== 'edit_resource' ? { classId: cls.id, classLabel: label(cls) } : {}),
          ...(intent !== 'open_resource' && intent !== 'edit_resource' ? { topic } : {}),
          ...(intent === 'create_lesson_plan' ? { minutes: minutes ?? 50 } : {}),
          ...(files.length ? { files: files.map(f => f.filename) } : {}),
        },
        ...(intent === 'create_presentation' ? { errorCode: 'not_available', errorParams: { intent } } : {}),
      };
      turn.actions.push(action);
      if (action.status !== 'processing') turn.status = 'done';
    }
    db.assistantTurns.push(turn);
    const reply = turn.clarification?.question ?? (body.language === 'en' ? 'Working on it.' : 'Trabajando en ello.');
    appendDemoAssistantExchange(u.id, body.chatId, { prompt: turn.message, reply, turnId: turn.id, ...(body.classId ? { classId: body.classId } : {}) });
    return respond(turn);
  }),

  http.get(api('/teacher/assistant/turns'), async ({ request }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const chatId = new URL(request.url).searchParams.get('chatId');
    const turns = db.assistantTurns.filter(t => t.teacherId === u.id && t.chatId === chatId);
    turns.forEach(finish);
    return HttpResponse.json({ turns: turns.map(publicTurn) });
  }),

  http.get(api('/teacher/assistant/turns/:id'), async ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const turn = db.assistantTurns.find(t => t.teacherId === u.id && t.id === params.id);
    if (!turn) return HttpResponse.json({ error: 'No encontrado', errorCode: 'turn_not_found' }, { status: 404 });
    finish(turn);
    return respond(turn);
  }),

  http.post(api('/teacher/assistant/turns/:id/retry'), async ({ request, params }) => {
    const u = requireRole(request, 'docente');
    if (isResponse(u)) return u;
    const turn = db.assistantTurns.find(t => t.teacherId === u.id && t.id === params.id);
    if (!turn) return HttpResponse.json({ error: 'No encontrado', errorCode: 'turn_not_found' }, { status: 404 });
    return respond(turn);
  }),
];
