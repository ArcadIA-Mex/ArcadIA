import { StrictMode } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { AssistantAction, AssistantTurn } from '@shared/assistant/contract';
import { buildRoutes, Providers } from '@/app/App';
import { tokenStore, type SavedChat } from '@/api';

const user = { id: 'teacher-fixture', nombre: 'Ana', apellido: 'Ruiz', email: 'teacher@example.test', role: 'docente', schoolId: 'school-fixture', schoolName: 'School' };
const cls7a = { id: 'class-7a', grade: 7, group_name: 'A', subject: 'Matemáticas', student_count: 4, is_active: 1 };
const cls8b = { id: 'class-8b', grade: 8, group_name: 'B', subject: 'Ciencias', student_count: 3, is_active: 1 };
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const path = (input: RequestInfo | URL) => new URL(String(input)).pathname;

const quizAction = (patch: Partial<AssistantAction> = {}): AssistantAction => ({
  id: 'action-1', ordinal: 0, intent: 'create_quiz', status: 'processing', retryable: false,
  assumptions: { classId: cls7a.id, classLabel: '7° A · Matemáticas', topic: 'Triángulos' }, ...patch,
});
const turnOf = (patch: Partial<AssistantTurn>): AssistantTurn => ({
  id: 'turn-1', chatId: 'chat-1', clientMessageId: 'client-1', message: 'Haz un cuestionario de triángulos', status: 'executing', actions: [], createdAt: 1, ...patch,
});

type Handler = (url: string, init?: RequestInit) => Response | Promise<Response> | undefined;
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
  expect(within(card).getByText('7° A · Matemáticas')).toBeInTheDocument();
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

it('sends the text of a clarification option', async () => {
  show('/docente/ia', (url, init) => {
    if (!(url.endsWith('/teacher/assistant') && isPost(init))) return undefined;
    const body = JSON.parse(String(init!.body));
    return json({ turn: turnOf({
      id: `turn-${sends().length}`, chatId: body.chatId, clientMessageId: body.clientMessageId, message: body.message, status: 'clarify',
      clarification: { code: 'class_required', question: '¿Para qué clase?', options: ['7° A · Matemáticas', '8° B · Ciencias'] },
    }) });
  }, { classes: [cls7a, cls8b] });
  // Two classes and nothing remembered: no class is guessed.
  expect(await screen.findByRole('combobox', { name: 'Clase del mensaje' })).toHaveValue('');
  await ask('Haz una tarea de fracciones');
  expect(await screen.findByText('¿Para qué clase?')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: '8° B · Ciencias' }));
  await waitFor(() => expect(sends()).toHaveLength(2));
  expect(sends()[1]).toMatchObject({ message: '8° B · Ciencias', chatId: sends()[0]!.chatId });
  expect(sends()[0]).not.toHaveProperty('classId');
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
