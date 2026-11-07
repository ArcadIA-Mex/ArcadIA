import { http, HttpResponse } from 'msw';
import type { AssistantAction, AssistantIntent, AssistantRequest, AssistantTurn } from '@shared/assistant/contract';
import type { DraftContent, DraftKind, QuizDraftContent } from '@shared/assessments/draftContract';
import { db } from '../db';
import { appendDemoAssistantExchange } from './learning';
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

function intentFor(message: string): AssistantIntent | 'clarify' {
  const text = message.toLowerCase();
  if (/actividad/.test(text)) return 'clarify';
  if (/presentaci|diapositiva|slides/.test(text)) return 'create_presentation';
  if (/cuestionario|quiz/.test(text)) return 'create_quiz';
  if (/tarea|assignment/.test(text)) return 'create_assignment';
  return 'answer';
}

const publicTurn = ({ teacherId: _, ...turn }: StoredTurn): AssistantTurn => structuredClone(turn);
const settled = (turn: AssistantTurn) => turn.status !== 'resolving' && turn.status !== 'executing';
const respond = (turn: StoredTurn) => HttpResponse.json({ turn: publicTurn(turn) }, { status: settled(turn) ? 200 : 202 });

/** Runs the pending actions the way the backend executors do: drafts only, never published. */
function finish(turn: StoredTurn) {
  if (turn.status !== 'executing') return;
  for (const action of turn.actions) {
    if (action.status !== 'processing') continue;
    const topic = action.assumptions.topic ?? 'Triángulos';
    if (action.intent === 'create_quiz' || action.intent === 'create_assignment') {
      const kind: DraftKind = action.intent === 'create_quiz' ? 'cuestionario' : 'tarea';
      const title = kind === 'cuestionario' ? `Cuestionario: ${topic}` : `Tarea: ${topic}`;
      const content: DraftContent = kind === 'cuestionario'
        ? { version: 1 as const, title, questions: QUESTIONS, timeLimitMinutes: null, generation: { topic } }
        : {
          version: 1 as const, title, instructions: 'Responde cada pregunta con tus palabras.', assignmentType: 'qa' as const, maxScore: 100, dueAt: null, unitId: null,
          questions: QUESTIONS.map(q => ({ type: 'open' as const, text: q.pregunta, points: 10 })), fuentes: [], generation: { topic },
        };
      const time = nowS();
      const draft = {
        id: newId('draft'), teacherId: turn.teacherId, kind, classId: action.assumptions.classId!, status: 'draft' as const, origin: 'assistant' as const,
        revision: 1, title, content, createdAt: time, updatedAt: time, published: null,
      };
      db.drafts.push(draft);
      Object.assign(action, { status: 'completed', result: { resource: { type: 'assessment_draft', kind, id: draft.id }, title, questionCount: QUESTIONS.length } });
    } else if (action.intent === 'answer') {
      Object.assign(action, { status: 'completed', result: { answer: { text: 'Puedes empezar con un ejemplo cotidiano y después mostrar la regla del libro.', sources: [] } } });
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
    const existing = db.assistantTurns.find(t => t.teacherId === u.id && t.clientMessageId === body.clientMessageId);
    if (existing) return respond(existing);
    const classes = db.classes.filter(c => c.teacher_ids.includes(u.id) && c.is_active === 1);
    if (body.classId && !classes.some(c => c.id === body.classId)) return HttpResponse.json({ error: 'Clase no encontrada', errorCode: 'class_not_found' }, { status: 404 });
    const label = (c: typeof classes[number]) => `${c.grade}° ${c.group_name} · ${c.subject}`;
    const turn: StoredTurn = {
      id: newId('turn'), teacherId: u.id, chatId: body.chatId, clientMessageId: body.clientMessageId, message: body.message.trim(),
      status: 'executing', actions: [], createdAt: nowS(),
    };
    const intent = intentFor(body.message);
    const cls = classes.find(c => c.id === body.classId) ?? (classes.length === 1 ? classes[0] : undefined);
    if (intent === 'clarify') {
      Object.assign(turn, { status: 'clarify', clarification: { question: '¿Quieres una tarea o un cuestionario?', options: ['Tarea', 'Cuestionario'] } });
    } else if ((intent === 'create_quiz' || intent === 'create_assignment') && !cls) {
      Object.assign(turn, { status: 'clarify', clarification: { code: 'class_required', question: '¿Para qué clase?', options: classes.slice(0, 4).map(label) } });
    } else {
      const action: AssistantAction = {
        id: newId('action'), ordinal: 0, intent, status: intent === 'create_presentation' ? 'unavailable' : 'processing', retryable: false,
        assumptions: { ...(cls ? { classId: cls.id, classLabel: label(cls) } : {}), topic: /tri[aá]ngulo/i.test(body.message) ? 'Triángulos' : body.message.slice(0, 60) },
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
