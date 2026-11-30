import { StrictMode } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { AssistantAction, AssistantTurn } from '@shared/assistant/contract';
import { buildRoutes, Providers } from '@/app/App';
import { tokenStore, type SavedChat } from '@/api';
import { passClickThrottle } from '@/test/clickThrottle';

const user = { id: 'teacher-fixture', nombre: 'Ana', apellido: 'Ruiz', email: 'teacher@example.test', role: 'docente', schoolId: 'school-fixture', schoolName: 'School' };
const cls7a = { id: 'class-7a', grade: 7, group_name: 'A', subject: 'Matemáticas', student_count: 4, is_active: 1 };
const cls8b = { id: 'class-8b', grade: 8, group_name: 'B', subject: 'Ciencias', student_count: 3, is_active: 1 };
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const path = (input: RequestInfo | URL) => new URL(String(input)).pathname;

const quizAction = (patch: Partial<AssistantAction> = {}): AssistantAction => ({
  id: 'action-1', ordinal: 0, intent: 'create_quiz', status: 'processing', retryable: false,
  assumptions: { classId: cls7a.id, classLabel: '2° de secundaria · A · Matemáticas', topic: 'Triángulos' }, ...patch,
});
const turnOf = (patch: Partial<AssistantTurn>): AssistantTurn => ({
  id: 'turn-1', chatId: 'chat-1', clientMessageId: 'client-1', message: 'Haz un cuestionario de triángulos', status: 'executing', actions: [], createdAt: 1, ...patch,
});

type Handler = (url: string, init?: RequestInit) => Response | Promise<Response | undefined> | undefined;
let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;
let router: ReturnType<typeof createMemoryRouter>;
let client: QueryClient;

function show(url: string, handler: Handler, { classes = [cls7a], role = 'docente', strict = false }: { classes?: unknown[]; role?: string; strict?: boolean } = {}) {
  const account = { ...user, role };
  localStorage.setItem('arcadia.user.v3', JSON.stringify(account));
  fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
    const url = path(input) + new URL(String(input)).search;
    const handled = await handler(url, init);
    if (handled) return handled;
    if (url.endsWith('/auth/me')) return json(account);
    if (url.endsWith('/teacher/classes')) return json(classes);
    if (url.includes('/chats?offset=')) return json({ items: [], nextOffset: null });
    if (url.includes('/teacher/monitor')) return json([]);
    if (url.endsWith('/student/limits')) return json({ dailyLimit: 30, promptsUsedToday: 0, isEnabled: true });
    return json([]);
  });
  vi.stubGlobal('fetch', fetchMock);
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } });
  router = createMemoryRouter(buildRoutes(), { initialEntries: [url] });
  const app = <Providers client={client}><RouterProvider router={router} /></Providers>;
  render(strict ? <StrictMode>{app}</StrictMode> : app);
}
const isPost = (init?: RequestInit) => init?.method === 'POST';
const sends = () => fetchMock.mock.calls.filter(([input, init]) => path(input).endsWith('/teacher/assistant') && isPost(init)).map(([, init]) => JSON.parse(String(init!.body)));
const calls = (fragment: string) => fetchMock.mock.calls.filter(([input]) => String(input).includes(fragment));

async function ask(text: string) {
  await userEvent.type(await screen.findByRole('textbox', { name: 'Tu mensaje' }), text);
  await userEvent.click(screen.getByRole('button', { name: 'Enviar mensaje' }));
}

beforeEach(() => {
  localStorage.clear(); tokenStore.set('test-session');
  vi.stubGlobal('scrollTo', vi.fn());
  const NativeRequest = globalThis.Request;
  vi.stubGlobal('Request', class extends NativeRequest { constructor(input: RequestInfo | URL, init?: RequestInit) { super(input, { ...init, signal: undefined }); } });
});
afterEach(() => { router.dispose(); client.clear(); tokenStore.clear(); vi.unstubAllGlobals(); });

it('has the academic sources switch in the message box, on by default for teachers, and sends it', async () => {
  show('/docente/ia', (url, init) => {
    if (!(url.endsWith('/teacher/assistant') && isPost(init))) return undefined;
    const body = JSON.parse(String(init!.body));
    return json({ turn: turnOf({ chatId: body.chatId, clientMessageId: body.clientMessageId, message: body.message, status: 'done', actions: [quizAction({ intent: 'answer', status: 'completed',
      result: { answer: { text: `Respuesta ${sends().length}`, sources: [{ libro: 'Matemáticas 1', pagina: 52 }] } } })] }) });
  });
  const toggle = await screen.findByRole('switch', { name: 'Permitir fuentes académicas' });
  expect(toggle).toBeChecked();
  expect(toggle.closest('form')).toContainElement(screen.getByRole('button', { name: 'Enviar mensaje' }));
  await ask('¿Cuánto suman los ángulos de un triángulo?');
  expect(await screen.findByText('Respuesta 1')).toBeInTheDocument();
  // The textbook answer shows its book and page.
  expect(screen.getByText(/Matemáticas 1 · p\. 52/)).toBeInTheDocument();
  await userEvent.click(toggle);
  passClickThrottle();
  await ask('Otra pregunta');
  await screen.findByText('Respuesta 2');
  expect(sends().map(body => body.allowExternal)).toEqual([true, false]);
  expect(localStorage.getItem(`arcadia.allowExternal.${user.id}`)).toBe('0');
});

it('explains when nothing in the textbooks answers and the switch is off', async () => {
  show('/docente/ia', (url, init) => url.endsWith('/teacher/assistant') && isPost(init)
    ? json({ turn: turnOf({ status: 'done', actions: [quizAction({ intent: 'answer', status: 'failed', errorCode: 'not_in_textbooks' })] }) })
    : undefined);
  await ask('¿Cómo motivo a mis alumnos?');
  expect(await screen.findByText(/No encontré esto en los libros de tus clases/)).toBeInTheDocument();
});

it('shows a working card, polls the turn, and links the finished draft to the wizard at review', async () => {
  let polls = 0;
  show('/docente/ia', (url, init) => {
    if (url.endsWith('/teacher/assistant') && isPost(init)) {
      const body = JSON.parse(String(init!.body));
      return json({ turn: turnOf({ chatId: body.chatId, clientMessageId: body.clientMessageId, message: body.message, actions: [quizAction()] }) }, 202);
    }
    if (url.endsWith('/teacher/assistant/turns/turn-1')) {
      polls++;
      const chatId = sends()[0]!.chatId;
      return json({ turn: turnOf({
        chatId, status: 'done',
        actions: [quizAction({ status: 'completed', result: { resource: { type: 'assessment_draft', kind: 'cuestionario', id: 'draft-9' }, title: 'Cuestionario: Triángulos', questionCount: 5 } })],
      }) });
    }
    return undefined;
  });
  // The only class is the default, shown on the chip and sent with the message.
  expect(await screen.findByRole('combobox', { name: 'Clase del mensaje' })).toHaveValue(cls7a.id);
  expect(screen.getByText('Para:')).toBeInTheDocument();
  await ask('Haz un cuestionario de triángulos');

  expect((await screen.findAllByText('Creando el cuestionario…')).length).toBeGreaterThan(0);
  const link = await screen.findByRole('link', { name: 'Revisar cuestionario' }, { timeout: 4000 });
  expect(link).toHaveAttribute('href', '/docente/quizzes/nuevo?draft=draft-9&from=assistant');
  const card = link.closest('div')!;
  expect(within(card).getByRole('heading', { name: 'Cuestionario: Triángulos' })).toBeInTheDocument();
  expect(within(card).getByText('2° de secundaria · A · Matemáticas')).toBeInTheDocument();
  expect(within(card).getByText('Triángulos')).toBeInTheDocument();
  expect(within(card).getByText('5')).toBeInTheDocument();
  expect(polls).toBe(1);

  const [body] = sends();
  expect(body).toMatchObject({ message: 'Haz un cuestionario de triángulos', classId: cls7a.id, language: 'es' });
  expect(body.clientMessageId).toMatch(/^[A-Za-z0-9_-]{8,100}$/);
  // The saved conversation joins the URL so a reload opens it again.
  await waitFor(() => expect(router.state.location.search).toBe(`?chat=${body.chatId}`));
  expect(localStorage.getItem('arcadia.assistant.class')).toBe(cls7a.id);
});

it('sends a failed message again under the same clientMessageId', async () => {
  let attempt = 0;
  show('/docente/ia', (url, init) => {
    if (!(url.endsWith('/teacher/assistant') && isPost(init))) return undefined;
    attempt++;
    if (attempt === 1) return json({ error: 'Unavailable' }, 503);
    const body = JSON.parse(String(init!.body));
    return json({ turn: turnOf({ chatId: body.chatId, clientMessageId: body.clientMessageId, status: 'done', actions: [quizAction({ intent: 'answer', status: 'completed', result: { answer: { text: 'Empieza con un ejemplo.', sources: [{ libro: 'Matemáticas 2', pagina: 40 }] } } })] }) });
  });
  await ask('¿Cómo explico los triángulos?');
  await userEvent.click(await screen.findByRole('button', { name: 'Reintentar' }));
  expect(await screen.findByText('Empieza con un ejemplo.')).toBeInTheDocument();
  expect(screen.getByText('Fuentes: Matemáticas 2 · p. 40')).toBeInTheDocument();
  const [first, second] = sends();
  expect(sends()).toHaveLength(2);
  expect(second.clientMessageId).toBe(first.clientMessageId);
  expect(second.chatId).toBe(first.chatId);
});

it('retries a failed action on the same turn and sends a suggestion as the next message', async () => {
  const failed = quizAction({ status: 'failed', errorCode: 'book_topic_not_in_index', errorParams: { topic: 'Fractales', subject: 'Matemáticas' }, suggestions: ['Haz un cuestionario sobre Triángulos'], retryable: true });
  show('/docente/ia', (url, init) => {
    if (url.endsWith('/teacher/assistant') && isPost(init)) {
      const body = JSON.parse(String(init!.body));
      return json({ turn: turnOf({ id: `turn-${sends().length}`, chatId: body.chatId, clientMessageId: body.clientMessageId, message: body.message, status: 'done', actions: [failed] }) });
    }
    if (url.endsWith('/teacher/assistant/turns/turn-1/retry') && isPost(init)) {
      return json({ turn: turnOf({ chatId: sends()[0]!.chatId, status: 'done', actions: [quizAction({ status: 'completed', result: { resource: { type: 'assessment_draft', kind: 'tarea', id: 'draft-2' }, title: 'Tarea: Fractales' } })] }) });
    }
    return undefined;
  });
  await ask('Haz un cuestionario de fractales');
  // The wizards' own copy, filled with the failure's parameters.
  expect(await screen.findByText('"Fractales" no está en el índice del libro de Matemáticas. Elige un tema de la lista.')).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: 'Haz un cuestionario sobre Triángulos' }));
  await waitFor(() => expect(sends()).toHaveLength(2));
  expect(sends()[1]).toMatchObject({ message: 'Haz un cuestionario sobre Triángulos', chatId: sends()[0]!.chatId });
  expect(sends()[1].clientMessageId).not.toBe(sends()[0].clientMessageId);

  await userEvent.click((await screen.findAllByRole('button', { name: 'Reintentar' }))[0]!);
  expect(await screen.findByRole('link', { name: 'Revisar tarea' })).toHaveAttribute('href', '/docente/tareas/nueva?draft=draft-2&from=assistant');
  expect(calls('/teacher/assistant/turns/turn-1/retry')).toHaveLength(1);
});

it('answers a class question by picking that class and sending the request again', async () => {
  show('/docente/ia', (url, init) => {
    if (!(url.endsWith('/teacher/assistant') && isPost(init))) return undefined;
    const body = JSON.parse(String(init!.body));
    return json({ turn: turnOf({
      id: `turn-${sends().length}`, chatId: body.chatId, clientMessageId: body.clientMessageId, message: body.message, status: 'clarify',
      clarification: { code: 'class_required', question: '¿Para qué clase?', options: ['2° de secundaria · A · Matemáticas', '3° de secundaria · B · Ciencias'] },
    }) });
  }, { classes: [cls7a, cls8b] });
  // Two classes and nothing remembered: no class is guessed.
  const chip = await screen.findByRole('combobox', { name: 'Clase del mensaje' });
  expect(chip).toHaveValue('');
  expect(screen.getByRole('option', { name: '3° de secundaria · B · Ciencias' })).toBeInTheDocument();
  await ask('Haz una tarea de fracciones');
  expect(await screen.findByText('¿Para qué clase?')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: '3° de secundaria · B · Ciencias' }));
  await waitFor(() => expect(sends()).toHaveLength(2));
  expect(sends()[1]).toMatchObject({ message: 'Haz una tarea de fracciones', classId: cls8b.id, chatId: sends()[0]!.chatId });
  expect(sends()[0]).not.toHaveProperty('classId');
  expect(chip).toHaveValue(cls8b.id);
});

it('sends the text of any other clarification option', async () => {
  show('/docente/ia', (url, init) => {
    if (!(url.endsWith('/teacher/assistant') && isPost(init))) return undefined;
    const body = JSON.parse(String(init!.body));
    return json({ turn: turnOf({
      id: `turn-${sends().length}`, chatId: body.chatId, clientMessageId: body.clientMessageId, message: body.message, status: 'clarify',
      clarification: { question: '¿Quieres una tarea o un cuestionario?', options: ['Tarea', 'Cuestionario'] },
    }) });
  }, { classes: [cls7a] });
  await ask('Haz una actividad');
  await userEvent.click(await screen.findByRole('button', { name: 'Cuestionario' }));
  await waitFor(() => expect(sends()).toHaveLength(2));
  expect(sends()[1]).toMatchObject({ message: 'Cuestionario', chatId: sends()[0]!.chatId });
});

it('rebuilds the cards of a saved conversation after a reload, without sending anything', async () => {
  const chat: SavedChat = {
    id: 'chat-1', title: 'Triángulos', agent: 'explica', subject: '', classId: cls8b.id,
    messages: [
      { role: 'user', text: 'Haz un cuestionario de triángulos', turnId: 'turn-1' },
      { role: 'assistant', text: 'Trabajando en ello.', sources: [], turnId: 'turn-1' },
      { role: 'user', text: '¿Cómo lo presento en clase?', turnId: 'turn-2' },
      { role: 'assistant', text: 'Trabajando en ello.', sources: [], turnId: 'turn-2' },
    ],
  };
  const turns = [
    turnOf({ status: 'done', actions: [quizAction({ status: 'completed', result: { resource: { type: 'assessment_draft', kind: 'cuestionario', id: 'draft-9' }, title: 'Cuestionario: Triángulos', questionCount: 5 } })] }),
    turnOf({ id: 'turn-2', clientMessageId: 'client-2', message: '¿Cómo lo presento en clase?', status: 'done', createdAt: 2,
      actions: [quizAction({ id: 'action-2', intent: 'create_presentation', status: 'unavailable', errorCode: 'not_available', errorParams: { intent: 'create_presentation' } })] }),
  ];
  show('/docente/ia?chat=chat-1', url => {
    if (url.includes('/chats?offset=')) return json({ items: [{ id: chat.id, title: chat.title, agent: chat.agent, subject: '', classId: chat.classId }], nextOffset: null });
    if (url.endsWith('/chats/chat-1')) return json(chat);
    if (url.endsWith('/teacher/assistant/turns?chatId=chat-1')) return json({ turns });
    return undefined;
  }, { classes: [cls7a, cls8b] });
  expect(await screen.findByRole('link', { name: 'Revisar cuestionario' })).toHaveAttribute('href', '/docente/quizzes/nuevo?draft=draft-9&from=assistant');
  expect(screen.getByText('Todavía no puedo crear presentaciones desde aquí.')).toBeInTheDocument();
  expect(screen.getByText('¿Cómo lo presento en clase?')).toBeInTheDocument();
  // Each turn is drawn once, from its record, not from the summary text.
  expect(screen.queryByText('Trabajando en ello.')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Triángulos' })).toHaveAttribute('aria-current', 'true');
  // The chip starts on the conversation's class.
  expect(screen.getByRole('combobox', { name: 'Clase del mensaje' })).toHaveValue(cls8b.id);
  expect(sends()).toHaveLength(0);
  expect(calls('/teacher/assistant/turns/')).toHaveLength(0);
});

it('sends a prompt from the dashboard panel to the assistant exactly once', async () => {
  localStorage.setItem('arcadia.assistant.class', cls8b.id);
  show('/docente', (url, init) => {
    if (!(url.endsWith('/teacher/assistant') && isPost(init))) return undefined;
    const body = JSON.parse(String(init!.body));
    return json({ turn: turnOf({ chatId: body.chatId, clientMessageId: body.clientMessageId, message: body.message, status: 'done',
      actions: [quizAction({ intent: 'answer', status: 'completed', result: { answer: { text: 'Usa material concreto.', sources: [] } } })] }) });
  }, { classes: [cls7a, cls8b], strict: true });
  const panel = await screen.findByRole('region', { name: '¿Qué te gustaría enseñar hoy?' });
  await userEvent.type(within(panel).getByRole('textbox', { name: 'Tu pregunta' }), '¿Cómo enseño fracciones?');
  await userEvent.click(within(panel).getByRole('button', { name: 'Enviar mensaje' }));

  expect(await screen.findByText('Usa material concreto.')).toBeInTheDocument();
  expect(router.state.location.pathname).toBe('/docente/ia');
  expect(sends()).toHaveLength(1);
  // The last class used is the default when the conversation has none.
  expect(sends()[0]).toMatchObject({ message: '¿Cómo enseño fracciones?', classId: cls8b.id });
  // The handed-over prompt is consumed: going back and forth doesn't send it again.
  await waitFor(() => expect(router.state.location.state).toBeNull());
  await router.navigate(-1);
  await router.navigate(1);
  expect(sends()).toHaveLength(1);
});

const storedFile = (body: { clientUploadId: string; file: { filename: string } }, patch: Record<string, unknown> = {}) => ({
  id: 'file-1', client_upload_id: body.clientUploadId, filename: body.file.filename, mime_type: 'text/plain', size_bytes: 14,
  status: 'ready', error_code: null, char_count: 14, created_at: 1, expires_at: null, ...patch,
});

async function attach(file: File) {
  await userEvent.click(await screen.findByRole('button', { name: 'Adjuntar archivos' }));
  await userEvent.upload(screen.getByLabelText('Arrastra tus archivos aquí o elige uno'), file);
}

it('uploads an attached file, waits for it, and sends its id with the message', async () => {
  let finishUpload!: () => void;
  const uploaded = new Promise<void>(resolve => { finishUpload = resolve; });
  show('/docente/ia', async (url, init) => {
    if (url.endsWith('/teacher/files') && isPost(init)) {
      await uploaded;
      return json(storedFile(JSON.parse(String(init!.body))), 201);
    }
    if (url.endsWith('/teacher/assistant') && isPost(init)) {
      const body = JSON.parse(String(init!.body));
      return json({ turn: turnOf({
        chatId: body.chatId, clientMessageId: body.clientMessageId, message: body.message, status: 'done', files: [{ id: 'file-1', filename: 'apuntes.txt' }],
        actions: [quizAction({ status: 'completed', assumptions: { ...quizAction().assumptions, files: ['apuntes.txt'] },
          result: { resource: { type: 'assessment_draft', kind: 'cuestionario', id: 'draft-3' }, title: 'Cuestionario: apuntes', questionCount: 3, books: ['apuntes.txt'] } })],
      }) });
    }
    return undefined;
  });
  await attach(new File(['Notas de clase'], 'apuntes.txt', { type: 'text/plain' }));
  // Extraction can take a while: the chip spins and sending waits for it.
  expect(await screen.findByText('Leer un PDF escaneado puede tardar hasta un minuto.')).toBeInTheDocument();
  expect(screen.getByText('Subiendo apuntes.txt…')).toBeInTheDocument();
  await userEvent.type(screen.getByRole('textbox', { name: 'Tu mensaje' }), 'Haz un cuestionario con mis apuntes');
  expect(screen.getByRole('button', { name: 'Enviar mensaje' })).toBeDisabled();
  finishUpload();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Enviar mensaje' })).toBeEnabled());
  await userEvent.click(screen.getByRole('button', { name: 'Enviar mensaje' }));

  const card = (await screen.findByRole('link', { name: 'Revisar cuestionario' })).closest('div')!;
  expect(within(card).getByText('apuntes.txt')).toBeInTheDocument();
  expect(sends()[0]).toMatchObject({ message: 'Haz un cuestionario con mis apuntes', fileIds: ['file-1'] });
  const upload = JSON.parse(String(calls('/teacher/files')[0]![1]!.body));
  expect(upload.file).toMatchObject({ filename: 'apuntes.txt', mime_type: 'text/plain', file_data: btoa('Notas de clase') });
  expect(upload.clientUploadId).toMatch(/^[A-Za-z0-9-]{16,80}$/);
  // The composer starts empty again, and the sent message shows its file.
  expect(screen.queryByRole('button', { name: 'Quitar apuntes.txt' })).not.toBeInTheDocument();
  expect(within(screen.getByRole('log', { name: 'Mensajes' })).getByRole('list', { name: 'Archivos adjuntos' })).toHaveTextContent('apuntes.txt');
});

it('says why a file could not be used, and leaves it out of the message', async () => {
  show('/docente/ia', (url, init) => {
    if (url.endsWith('/teacher/files') && isPost(init)) return json(storedFile(JSON.parse(String(init!.body)), { id: 'file-2', status: 'failed', error_code: 'file_empty', char_count: 0 }), 201);
    if (url.endsWith('/teacher/assistant') && isPost(init)) {
      const body = JSON.parse(String(init!.body));
      return json({ turn: turnOf({ chatId: body.chatId, clientMessageId: body.clientMessageId, message: body.message, status: 'done',
        actions: [quizAction({ intent: 'answer', status: 'completed', result: { answer: { text: 'Con gusto.', sources: [] } } })] }) });
    }
    return undefined;
  });
  await attach(new File(['   '], 'vacio.txt', { type: 'text/plain' }));
  expect(await screen.findByText('Este archivo no tiene texto que se pueda usar.')).toBeInTheDocument();
  await ask('¿Cómo explico las fracciones?');
  expect(await screen.findByText('Con gusto.')).toBeInTheDocument();
  expect(sends()[0]).not.toHaveProperty('fileIds');
});

it('says an edit of a published assignment went into a new draft copy', async () => {
  const chat: SavedChat = {
    id: 'chat-1', title: 'Planeación', agent: 'explica', subject: '', classId: cls7a.id,
    messages: [{ role: 'user' as const, text: 'Haz las preguntas más difíciles', turnId: 'turn-1' }, { role: 'assistant' as const, text: 'Trabajando en ello.', sources: [], turnId: 'turn-1' }],
  };
  const turns = [turnOf({ id: 'turn-1', clientMessageId: 'c-1', message: 'Haz las preguntas más difíciles', status: 'done', createdAt: 1,
    actions: [quizAction({ id: 'a-1', intent: 'edit_resource', status: 'completed', assumptions: { resourceTitle: 'Tarea: Equilibrio de Nash' },
      result: { resource: { type: 'assessment_draft', kind: 'tarea', id: 'draft-copy' }, title: 'Tarea: Equilibrio de Nash (copia editada)', questionCount: 5, change: 'rewrite', copiedFromPublished: true } })] })];
  show('/docente/ia?chat=chat-1', url => {
    if (url.endsWith('/chats/chat-1')) return json(chat);
    if (url.endsWith('/teacher/assistant/turns?chatId=chat-1')) return json({ turns });
    return undefined;
  });
  expect(await screen.findByText(/Ya estaba publicado, así que hice el cambio en una copia nueva como borrador/)).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Tarea: Equilibrio de Nash (copia editada)' })).toBeInTheDocument();
});

it('links lesson plans, edits and opened resources to their screens', async () => {
  const chat: SavedChat = {
    id: 'chat-1', title: 'Planeación', agent: 'explica', subject: '', classId: cls7a.id,
    messages: ['turn-1', 'turn-2', 'turn-3', 'turn-4'].flatMap((turnId, i) => [
      { role: 'user' as const, text: `Mensaje ${i}`, turnId }, { role: 'assistant' as const, text: 'Trabajando en ello.', sources: [], turnId },
    ]),
  };
  const turns = [
    turnOf({ id: 'turn-1', clientMessageId: 'c-1', message: 'Haz un plan de clase de triángulos de 45 minutos', status: 'done', createdAt: 1,
      actions: [quizAction({ id: 'a-1', intent: 'create_lesson_plan', status: 'completed', assumptions: { classId: cls7a.id, classLabel: '2° de secundaria · A · Matemáticas', topic: 'Triángulos', minutes: 45 },
        result: { resource: { type: 'lesson_plan', id: 'l-9' }, title: 'Ángulos del triángulo', minutes: 45, books: ['Matemáticas 1'] } })] }),
    turnOf({ id: 'turn-2', clientMessageId: 'c-2', message: 'Agrégale dos preguntas al cuestionario', status: 'done', createdAt: 2,
      actions: [quizAction({ id: 'a-2', intent: 'edit_resource', status: 'completed', assumptions: { resourceTitle: 'Cuestionario: Triángulos' },
        result: { resource: { type: 'assessment_draft', kind: 'cuestionario', id: 'draft-9' }, title: 'Cuestionario: Triángulos', questionCount: 7, change: 'add_questions', added: 2 } })] }),
    turnOf({ id: 'turn-3', clientMessageId: 'c-3', message: 'Abre el cuestionario 3', status: 'done', createdAt: 3,
      actions: [quizAction({ id: 'a-3', intent: 'open_resource', status: 'completed', assumptions: {}, result: { resource: { type: 'quiz', id: 'quiz-3' }, title: 'Cuestionario 3' } })] }),
    turnOf({ id: 'turn-4', clientMessageId: 'c-4', message: 'Agrégale una pregunta', status: 'done', createdAt: 4,
      actions: [quizAction({ id: 'a-4', intent: 'edit_resource', status: 'failed', errorCode: 'draft_published', assumptions: {}, result: { resource: { type: 'quiz', id: 'quiz-3' }, title: 'Cuestionario 3' } })] }),
  ];
  show('/docente/ia?chat=chat-1', url => {
    if (url.endsWith('/chats/chat-1')) return json(chat);
    if (url.endsWith('/teacher/assistant/turns?chatId=chat-1')) return json({ turns });
    return undefined;
  });

  const lesson = await screen.findByRole('link', { name: 'Abrir plan de clase' });
  expect(lesson).toHaveAttribute('href', '/docente/lecciones/l-9');
  const lessonCard = lesson.closest('div')!;
  expect(within(lessonCard).getByRole('heading', { name: 'Ángulos del triángulo' })).toBeInTheDocument();
  expect(within(lessonCard).getByText('45 min')).toBeInTheDocument();
  expect(within(lessonCard).getByText('Matemáticas 1')).toBeInTheDocument();

  const edit = screen.getByRole('link', { name: 'Revisar cuestionario' });
  expect(edit).toHaveAttribute('href', '/docente/quizzes/nuevo?draft=draft-9&from=assistant');
  const editCard = edit.closest('div')!;
  expect(within(editCard).getByText('Cambios guardados')).toBeInTheDocument();
  expect(within(editCard).getByText('Preguntas agregadas: 2.')).toBeInTheDocument();

  const opened = screen.getAllByRole('link', { name: 'Abrir cuestionario' });
  expect(opened.map(link => link.getAttribute('href'))).toEqual(['/docente/quizzes/quiz-3', '/docente/quizzes/quiz-3']);
  expect(screen.getByText('Esto es lo que encontré.')).toBeInTheDocument();
  expect(screen.getByText('Ya está publicado, así que no lo cambié. Ábrelo para revisarlo.')).toBeInTheDocument();
  expect(sends()).toHaveLength(0);
});
