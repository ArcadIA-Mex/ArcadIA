import { http, HttpResponse } from 'msw';
import type { SavedChat, AgentName, BookInfo, BookPage, CurriculumNode, ScheduleClassRow, StudentQuizDetail, TocItem } from '@/api';
import type { AgentResponseExtras, OpenAnswerGrade, StudentQuizExtras } from '@/api/proposed';
import type { MockQuizQuestion } from '../db';
import { db } from '../db';
import { mockPrompts } from '../prompts';
import { api, badRequest, isResponse, latency, newId, notFound, nowS, requireRole, userFromRequest, unauthorized } from './util';

const LIBRO = 'Saberes y pensamiento científico. Segundo grado';
const GRACE_SECONDS = 30;

export function capFor(studentId: string) {
  const override = db.aiSettings.class_overrides.find((o) => db.classes.find((c) => c.id === o.class_id)?.student_ids.includes(studentId));
  return { daily: override?.daily_cap ?? db.aiSettings.daily_cap, busca: db.aiSettings.busca_daily_cap };
}

function studentQuizzes(studentId: string) {
  const classIds = db.classes.filter((c) => c.student_ids.includes(studentId)).map((c) => c.id);
  return db.quizzes.filter((q) => classIds.includes(q.class_id));
}

const OFF_TOPIC = /f[uú]tbol|videojuego|pel[ií]cula|novia|novio|tiktok|minecraft/i;
const HOMEWORK = /tarea|despej|resuelv|3x \+ 5|2x − 4|2x - 4/i;

function answerFor(agent: AgentName, _prompt: string, extra: { tipo?: string; sesiones?: number; topic?: string }) {
  const topic = extra.topic ?? 'Ecuaciones lineales';
  switch (agent) {
    case 'explica':
      return `## ${topic}\n\nUna **ecuación** es una igualdad con un valor desconocido, la **incógnita**. Para encontrarla usamos operaciones inversas en ambos lados, como en una balanza.\n\n$$3x + 5 = 20 \\Rightarrow 3x = 15 \\Rightarrow x = 5$$\n\n1. Resta 5 en ambos lados.\n2. Divide entre 3.\n3. Comprueba: $3(5) + 5 = 20$.`;
    case 'resumia':
      return `## Resumen${extra.tipo ? ` (${extra.tipo})` : ''}\n\n- Una ecuación lineal tiene una sola incógnita con exponente 1.\n- Se resuelve aplicando la misma operación en ambos lados.\n- Siempre conviene comprobar el resultado sustituyendo.`;
    case 'destaca':
      return `## Conceptos clave\n\n- **Ecuación**: igualdad con una incógnita.\n- **Incógnita**: valor que buscamos.\n- **Operación inversa**: la que deshace otra (suma ↔ resta).\n- **Igualdad**: ambos lados valen lo mismo.`;
    case 'planifica':
      return `## Plan de estudio (${extra.sesiones ?? 3} sesiones)\n\n1. **Sesión 1**: repasa qué es una ecuación (págs. 78–80).\n2. **Sesión 2**: practica despejes de un paso (págs. 80–85).\n3. **Sesión 3**: resuelve problemas con ecuaciones (págs. 86–96).`;
    case 'busca':
      return `Una incógnita es el valor desconocido de una ecuación. Tu libro lo explica en la página 80.`;
  }
}

const demoChats = new Map<string,SavedChat[]>();

/** Mirrors appendAssistantExchange in the backend: each message carries the turn it belongs to. */
export function appendDemoAssistantExchange(userId: string, chatId: string, exchange: {
  prompt: string; reply: string; turnId: string; classId?: string
  /** The student assistant's chip and the chat's own key, like the backend's chat metadata. */
  meta?: { subject?: string; sectionId?: string; contextKey?: string }
}) {
  const all = demoChats.get(userId) ?? [];
  // The backend stores 'asistente' as the agent of assistant chats; the web type only lists the student agents.
  const chat: SavedChat = all.find(c => c.id === chatId) ?? { id: chatId, title: exchange.prompt.slice(0, 70), agent: 'asistente' as unknown as AgentName, subject: '', messages: [] };
  chat.classId = exchange.classId;
  if (exchange.meta) Object.assign(chat, { subject: exchange.meta.subject ?? chat.subject, sectionId: exchange.meta.sectionId, contextKey: exchange.meta.contextKey ?? chat.contextKey });
  chat.messages.push({ role: 'user', text: exchange.prompt, turnId: exchange.turnId }, { role: 'assistant', text: exchange.reply, sources: [], turnId: exchange.turnId });
  if (chat.messages.length > 100) chat.messages = chat.messages.slice(-100);
  demoChats.set(userId, [chat, ...all.filter(c => c.id !== chatId)]);
}
export const learningHandlers = [
  http.get(api('/chats/context'), ({request})=>{
    const user=userFromRequest(request);
    if (!user) return unauthorized();
    const key=new URL(request.url).searchParams.get('key');
    const chat=(demoChats.get(user.id) ?? []).find(item=>item.contextKey===key);
    if(!chat)return HttpResponse.json(null);
    const {messages:_,...metadata}=chat;
    return HttpResponse.json(metadata);
  }),
  http.get(api('/chats'), ({request})=>{
    const user=userFromRequest(request);
    if (!user) return unauthorized();
    const all=demoChats.get(user.id) ?? [];
    const offset=Number(new URL(request.url).searchParams.get('offset') ?? '0');
    if (!Number.isSafeInteger(offset) || offset<0) return badRequest('Offset inválido');
    const items=all.slice(offset,offset+25).map(({messages:_,...metadata})=>metadata);
    return HttpResponse.json({items,nextOffset:offset+25<all.length?offset+25:null});
  }),
  http.get(api('/chats/:id'), ({request,params})=>{
    const user=userFromRequest(request);
    if (!user) return unauthorized();
    const chat=(demoChats.get(user.id) ?? []).find(item=>item.id===params.id);
    return chat ? HttpResponse.json(chat) : notFound();
  }),
  http.get(api('/student/limits'), ({ request }) => {
    const u = requireRole(request, 'estudiante');
    if (isResponse(u)) return u;
    const cap = capFor(u.id);
    return HttpResponse.json({
      dailyLimit: cap.daily,
      buscaDailyLimit: cap.busca,
      promptsUsedToday: db.promptCounts[u.id] ?? 0,
      buscaUsedToday: db.promptCounts[`${u.id}:busca`] ?? 0,
      isEnabled: true,
    });
  }),

  http.post(api('/student/agent'), async ({ request }) => {
    const u = requireRole(request, 'estudiante');
    if (isResponse(u)) return u;
    await latency(900);
    const body = (await request.json()) as { chatId?: string; contextKey?: string; book?: string; sectionId?: string; agent: AgentName; prompt: string; subject?: string; topic?: string; tipo?: string; sesiones?: number };
    if (!body.prompt?.trim()) return badRequest('Escribe tu pregunta');
    const cap = capFor(u.id);
    const key = body.agent === 'busca' ? `${u.id}:busca` : u.id;
    const used = db.promptCounts[key] ?? 0;
    const limit = body.agent === 'busca' ? cap.busca : cap.daily;
    if (used >= limit) {
      return HttpResponse.json({ error: 'Llegaste a tu límite de preguntas de hoy. Se reinicia a las 00:00.', code: 'daily_limit' }, { status: 429 });
    }
    db.promptCounts[key] = used + 1;

    const fuentes = [
      { libro: LIBRO, materia: 'Matemáticas', pagina: 80, seccion: 'Despejar una incógnita' },
      { libro: LIBRO, materia: 'Matemáticas', pagina: 84, seccion: 'Problemas con ecuaciones' },
    ];
    let respuesta: string;
    let extras: AgentResponseExtras;
    if (OFF_TOPIC.test(body.prompt)) {
      respuesta = 'No encontré ese tema en tu libro de esta materia. Pregúntame algo sobre lo que estás estudiando en clase, por ejemplo ecuaciones o proporcionalidad.';
      extras = { modo: 'sin_fuente', fuentes_detalle: [] };
    } else if (HOMEWORK.test(body.prompt) && body.agent !== 'busca') {
      respuesta = '## Una pista para empezar\n\nNo te daré el resultado, pero sí el camino:\n\n- ¿Qué número está **sumando** a la $x$? ¿Cuál es la operación inversa?\n- Después de quitarlo, ¿qué número **multiplica** a la $x$?\n\nRevisa el ejemplo de la página 84 y compara tus pasos.';
      extras = { modo: 'pista', fuentes_detalle: fuentes };
    } else {
      respuesta = answerFor(body.agent, body.prompt, body);
      extras = { modo: 'respuesta', fuentes_detalle: body.agent === 'busca' ? fuentes.slice(0, 1) : fuentes };
    }
    let chat: SavedChat | undefined;
    if (body.chatId) {
      const all=demoChats.get(u.id) ?? [];
      chat=all.find(c=>c.id===body.chatId) ?? {id:body.chatId,title:body.prompt.slice(0,70),agent:body.agent,contextKey:body.contextKey,subject:body.subject ?? '',book:body.book,sectionId:body.sectionId,messages:[]};
      chat.messages.push({role:'user',text:body.prompt},{role:'assistant',text:respuesta,sources:extras.fuentes_detalle ?? []});
      if(chat.messages.length>100) chat.messages=chat.messages.slice(-100);
      demoChats.set(u.id,[chat,...all.filter(c=>c.id!==chat!.id)]);
    }
    return HttpResponse.json({
      chat,
      respuesta,
      fuentes: (extras.fuentes_detalle ?? []).map(({ libro, materia, pagina }) => ({ libro, materia, pagina })),
      fuente: extras.fuentes_detalle?.[0] ?? null,
      promptsUsedToday: db.promptCounts[u.id] ?? 0,
      dailyLimit: cap.daily,
      ...extras,
    });
  }),

  http.get(api('/student/books'), async ({ request }) => {
    const u = requireRole(request, 'estudiante');
    if (isResponse(u)) return u;
    await latency();
    const books: BookInfo[] = [
      { book_title: LIBRO, file_name: 'saberes-2.pdf', subject: 'Saberes y pensamiento científico', unit_count: 5, max_page: 240 },
      { book_title: 'Ética, naturaleza y sociedades. Segundo grado', file_name: 'etica-2.pdf', subject: 'Ética, naturaleza y sociedades', unit_count: 4, max_page: 220 },
      { book_title: 'Lenguajes. Segundo grado', file_name: 'lenguajes-2.pdf', subject: 'Lenguajes', unit_count: 6, max_page: 260 },
    ];
    return HttpResponse.json(books);
  }),

  // Demo text per page: the unit that covers the page, as the real endpoint returns OCR text.
  // A textbook section of one of the student's classes, with a page of demo text (Mi estudio plans and the assistant link here).
  http.get(api('/student/textbook-sections/:id'), async ({ request, params }) => {
    const u = requireRole(request, 'estudiante');
    if (isResponse(u)) return u;
    await latency(200);
    for (const cls of db.classes.filter(c => c.student_ids.includes(u.id) && c.is_active)) {
      for (const book of db.curriculum[cls.id]?.books ?? []) {
        for (const discipline of book.disciplines) {
          const node = discipline.units.flatMap((unit): CurriculumNode[] => [unit, ...unit.children]).find(n => n.id === params.id);
          if (!node) continue;
          const content = `${node.title}\n\nEn esta sección del libro de ${cls.subject} estudiarás ${node.title.toLowerCase()} con ejemplos resueltos paso a paso y ejercicios para practicar en tu cuaderno.`;
          return HttpResponse.json({
            section: { id: node.id, unit_name: node.title, subject: cls.subject, book_title: book.title, file_name: `${cls.id}.pdf`, page_number: node.pageStart, page_end: node.pageEnd },
            totalPages: 220,
            pages: [{ page: node.pageStart, content }],
          });
        }
      }
    }
    return notFound();
  }),

  http.get(api('/student/book-page'), async ({ request }) => {
    const u = requireRole(request, 'estudiante');
    if (isResponse(u)) return u;
    await latency();
    const url = new URL(request.url);
    if (url.searchParams.get('book') !== LIBRO) return notFound();
    const firstPage = 60;
    const lastPage = 240;
    const page = Math.min(lastPage, Math.max(firstPage, Math.trunc(Number(url.searchParams.get('page'))) || firstPage));
    const units = db.curriculum['c-1']!.books[0]!.disciplines.flatMap((d) => d.units.flatMap((x) => [x, ...x.children]));
    const covering = units
      .filter((x: CurriculumNode) => x.pageStart !== null && x.pageStart <= page && (x.pageEnd ?? x.pageStart) >= page)
      .sort((a, b) => b.depth - a.depth)[0];
    const text = covering
      ? `${covering.title}\n\nEn estas páginas trabajarás ${covering.title.toLowerCase()}. Lee con atención los ejemplos y resuelve los ejercicios en tu cuaderno.\n\nRecuerda: para despejar una incógnita, aplica la operación inversa en ambos lados de la igualdad y comprueba tu resultado.`
      : '';
    const body: BookPage = { book: LIBRO, page, firstPage, lastPage, text };
    return HttpResponse.json(body);
  }),

  http.get(api('/student/toc-book/:book'), async ({ request, params }) => {
    const u = requireRole(request, 'estudiante');
    if (isResponse(u)) return u;
    await latency();
    const book = decodeURIComponent(String(params.book));
    const cur = db.curriculum['c-1']!;
    let order = 0;
    const items: TocItem[] = [];
    if (book === LIBRO) {
      for (const d of cur.books[0]!.disciplines) {
        const dId = `d-${d.name}`;
        items.push({ id: dId, unit_name: d.name ?? '', page_number: null, book_title: book, subject: cur.subject, item_order: order++, depth: 0, discipline: d.name, parent_id: null });
        for (const u1 of d.units) {
          items.push({ id: u1.id, unit_name: u1.title, page_number: u1.pageStart, book_title: book, subject: cur.subject, item_order: order++, depth: 1, discipline: d.name, parent_id: dId });
          for (const s of u1.children) {
            items.push({ id: s.id, unit_name: s.title, page_number: s.pageStart, book_title: book, subject: cur.subject, item_order: order++, depth: 2, discipline: d.name, parent_id: u1.id });
          }
        }
      }
    } else {
      ['Unidad 1. Identidad y convivencia', 'Unidad 2. La Independencia de México', 'Unidad 3. Derechos humanos'].forEach((title, i) =>
        items.push({ id: `${book}-${i}`, unit_name: title, page_number: 10 + i * 40, book_title: book, subject: book.split('.')[0], item_order: i, depth: 1, discipline: null, parent_id: null }),
      );
    }
    return HttpResponse.json(items);
  }),

  http.get(api('/student/schedule'), ({ request }) => {
    const u = requireRole(request, 'estudiante');
    if (isResponse(u)) return u;
    const rows: ScheduleClassRow[] = db.classes
      .filter((c) => c.student_ids.includes(u.id) && c.is_active)
      .map((c) => {
        const tch = db.teachers.find((t) => t.id === c.teacher_ids[0]);
        return { ...c, student_count: c.student_ids.length, teacher_nombre: tch?.nombre, teacher_apellido: tch?.apellido };
      });
    return HttpResponse.json(rows);
  }),

  http.get(api('/student/history'), ({ request }) => {
    const u = requireRole(request, 'estudiante');
    if (isResponse(u)) return u;
    return HttpResponse.json(
      mockPrompts.filter((p) => p.student_id === u.id).map((p) => ({ id: p.id, agent: p.agent, subject: p.subject, prompt: p.prompt, response_preview: p.response_preview, created_at: p.created_at })),
    );
  }),

  // ── Timed, mixed quizzes (US-05) ──────────────────────────────────────────
  http.get(api('/student/quizzes/:id'), async ({ request, params }) => {
    const u = requireRole(request, 'estudiante');
    if (isResponse(u)) return u;
    await latency();
    const q = studentQuizzes(u.id).find((x) => x.id === params.id);
    if (!q) return notFound();
    const cls = db.classes.find((c) => c.id === q.class_id)!;
    const attempt = db.attempts.find((a) => a.quiz_id === q.id && a.student_id === u.id);
    const submitted = !!attempt?.submitted_at;
    const released = submitted && attempt?.status === 'released';
    const body: StudentQuizDetail & StudentQuizExtras = {
      id: q.id,
      title: q.title,
      grade: cls.grade,
      subject: cls.subject,
      quiz_number: q.quiz_number,
      questions: q.questions.map((x, i) => ({
        pregunta: x.pregunta,
        opciones: x.opciones,
        ...(submitted ? { respuesta: x.respuesta, explicacion: x.explicacion, student_answer: attempt?.answers?.[i] } : {}),
      })),
      attempt: submitted ? { score: attempt!.score ?? 0, total: attempt!.total ?? 0, submitted_at: attempt!.submitted_at!, answers: attempt!.answers ?? [] } : null,
      time_limit_minutes: q.time_limit_minutes,
      question_types: q.questions.map((x) => x.type),
      session: attempt && !submitted ? { started_at: attempt.started_at, deadline_at: attempt.deadline_at, server_now: nowS() } : null,
      open_pending: submitted && !released && q.questions.some((x) => x.type === 'open'),
      open_results: released ? (attempt?.open ?? []).map((g) => ({ question_index: g.question_index, score: g.score ?? 0, feedback: g.feedback })) : null,
    };
    return HttpResponse.json(body);
  }),

  http.post(api('/student/quizzes/:id/submit'), async ({ request, params }) => {
    const u = requireRole(request, 'estudiante');
    if (isResponse(u)) return u;
    await latency();
    const q = studentQuizzes(u.id).find((x) => x.id === params.id);
    if (!q) return notFound();
    const { answers } = (await request.json()) as { answers: string[] };
    let attempt = db.attempts.find((a) => a.quiz_id === q.id && a.student_id === u.id);
    if (attempt?.submitted_at) return badRequest('Ya entregaste este quiz');
    if (!attempt) {
      attempt = { id: newId('att'), quiz_id: q.id, student_id: u.id, started_at: nowS(), deadline_at: null, answers: null, score: null, total: null, submitted_at: null };
      db.attempts.push(attempt);
    }
    const now = nowS();
    if (attempt.deadline_at && now > attempt.deadline_at + GRACE_SECONDS) {
      return HttpResponse.json({ error: 'El tiempo del quiz terminó.', code: 'quiz_expired' }, { status: 409 });
    }
    const closed = q.questions.map((x, i) => ({ x, i })).filter(({ x }) => x.type === 'mcq');
    const score = closed.filter(({ x, i }) => (answers[i] ?? '') === x.respuesta).length;
    const open = draftOpenGrades(q.questions, answers);
    Object.assign(attempt, {
      answers,
      score,
      total: closed.length,
      submitted_at: now,
      auto_submitted: attempt.deadline_at !== null && now >= attempt.deadline_at,
      open,
      // Only fully multiple-choice attempts skip review (security audit finding H5).
      status: open.length ? 'draft' : 'released',
      released_at: open.length ? null : now,
    });
    return HttpResponse.json({ score, total: closed.length, percent: closed.length ? Math.round((score / closed.length) * 100) : 0 });
  }),
];

/** Stand-in for Evalúa: a blank answer gets 0, a short one 0.5, anything longer 1. */
function draftOpenGrades(questions: MockQuizQuestion[], answers: string[]): OpenAnswerGrade[] {
  return questions.flatMap((x, i) => {
    if (x.type !== 'open') return [];
    const text = (answers[i] ?? '').trim();
    const [aiScore, aiFeedback] = !text
      ? [0, 'No hay respuesta.']
      : text.length < 25
        ? [0.5, 'La idea va en buen camino, pero falta explicar el procedimiento completo.']
        : [1, 'Explica el procedimiento con claridad y en orden.'];
    return [{ question_index: i, ai_score: aiScore, ai_feedback: aiFeedback, score: null, feedback: null }];
  });
}
