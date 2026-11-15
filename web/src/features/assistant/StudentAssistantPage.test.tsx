import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { StudentAssistantAction, StudentAssistantTurn } from '@shared/assistant/studentContract';
import { buildRoutes, Providers } from '@/app/App';
import { tokenStore } from '@/api';

const account = { id: 'student-fixture', nombre: 'Val', apellido: 'Ortiz', email: 'student@example.test', role: 'estudiante', grade: 7, groupName: 'B', schoolId: 'school-fixture', schoolName: 'School' };
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const path = (input: RequestInfo | URL) => new URL(String(input)).pathname;

const turnOf = (patch: Partial<StudentAssistantTurn>): StudentAssistantTurn => ({
  id: 'turn-1', chatId: 'chat-1', clientMessageId: 'client-1', message: 'Hazme tarjetas', status: 'executing', actions: [], context: {}, createdAt: 1, ...patch,
});
const action = (patch: Partial<StudentAssistantAction>): StudentAssistantAction => ({
  id: 'action-1', ordinal: 0, intent: 'create_flashcards', status: 'processing', retryable: false, assumptions: { subject: 'Matemáticas' }, ...patch,
});

type Handler = (url: string, init?: RequestInit) => Response | Promise<Response | undefined> | undefined;
let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;

function show(url: string, handler: Handler = () => undefined, limits = { dailyLimit: 30, promptsUsedToday: 2, isEnabled: true }) {
  localStorage.setItem('arcadia.user.v3', JSON.stringify(account));
  fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
    const url = path(input) + new URL(String(input)).search;
    const handled = await handler(url, init);
    if (handled) return handled;
    if (url.endsWith('/auth/me')) return json(account);
    if (url.includes('/chats?offset=')) return json({ items: [], nextOffset: null });
    if (url.endsWith('/student/limits')) return json(limits);
    if (url.endsWith('/student/schedule')) return json([{ id: 'c-1', subject: 'Matemáticas', grade: 7, group_name: 'B' }]);
    if (url.includes('/student/toc/')) return json([{ id: 'sec-1', unit_name: 'Fracciones', depth: 1, item_order: 0, book_title: 'Libro' }]);
    return json([]);
  });
  vi.stubGlobal('fetch', fetchMock);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } });
  const router = createMemoryRouter(buildRoutes(), { initialEntries: [url] });
  render(<Providers client={client}><RouterProvider router={router} /></Providers>);
  return router;
}
const posts = () => fetchMock.mock.calls.filter(([input, init]) => path(input).endsWith('/student/assistant') && init?.method === 'POST').map(([, init]) => JSON.parse(String(init!.body)));

beforeEach(() => {
  localStorage.clear(); tokenStore.set('test-session');
  vi.stubGlobal('scrollTo', vi.fn());
});
afterEach(() => vi.unstubAllGlobals());

it('is the student assistant: no class chip and no teacher calls', async () => {
  show('/estudiante/agentes');
  expect(await screen.findByRole('heading', { level: 1, name: 'Asistente IA' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: '¿Qué quieres aprender hoy?' })).toBeInTheDocument();
  expect(await screen.findByText('2 de 30 consultas hoy')).toBeInTheDocument();
  expect(screen.queryByRole('combobox', { name: 'Clase del mensaje' })).not.toBeInTheDocument();
  expect(fetchMock.mock.calls.some(([input]) => String(input).includes('/api/teacher/'))).toBe(false);
});

it.each([
  ['/estudiante/agentes/resumia?topic=Fracciones', 'Resume Fracciones'],
  ['/estudiante/agentes?agent=planifica', 'Hazme tarjetas de repaso de este tema'],
  ['/estudiante/agentes?subject=Matem%C3%A1ticas&agent=destaca', '¿Cuáles son las ideas clave de este tema?'],
  ['/estudiante/agentes?subject=Matem%C3%A1ticas&topic=Ecuaciones', 'Explícame Ecuaciones'],
  ['/estudiante/agentes/busca', 'Busca en mi libro este tema'],
  ['/estudiante/agentes?subject=Matem%C3%A1ticas&agent=summarize', 'Resume este tema'],
  ['/estudiante/agentes?agent=highlight&topic=Fracciones', '¿Cuáles son las ideas clave de Fracciones?'],
])('old link %s starts with its prompt written, not sent', async (url, prompt) => {
  show(url);
  expect(await screen.findByRole('textbox', { name: 'Tu mensaje' })).toHaveValue(prompt);
  expect(posts()).toHaveLength(0);
});

it('blocks sending at the daily limit', async () => {
  show('/estudiante/agentes', undefined, { dailyLimit: 30, promptsUsedToday: 30, isEnabled: true });
  expect(await screen.findByText('Llegaste a tu límite de consultas de hoy. Se reinicia a medianoche.')).toBeInTheDocument();
  await userEvent.type(screen.getByRole('textbox', { name: 'Tu mensaje' }), 'Hola{Enter}');
  expect(screen.getByRole('button', { name: 'Enviar mensaje' })).toBeDisabled();
  expect(posts()).toHaveLength(0);
});

it('sends the subject and section chips, polls, and links the saved study item', async () => {
  let polled = false;
  let ids = { chatId: '', clientMessageId: '' };
  show('/estudiante/agentes', (url, init) => {
    if (url.endsWith('/student/assistant') && init?.method === 'POST') {
      const body = JSON.parse(String(init.body));
      ids = { chatId: body.chatId, clientMessageId: body.clientMessageId };
      return json({ turn: turnOf({ ...ids, actions: [action({})] }), quota: { used: 3, limit: 30 } }, 202);
    }
    if (url.includes('/student/assistant/turns?chatId=')) return json({ turns: [] });
    if (url.endsWith('/student/assistant/turns/turn-1')) {
      polled = true;
      return json({ turn: turnOf({ ...ids, status: 'done', actions: [action({ status: 'completed', result: { resource: { type: 'study_item', kind: 'flashcards', id: 'st-9' }, title: 'Fracciones', size: 8 } })] }), quota: { used: 3, limit: 30 } });
    }
    return undefined;
  });
  await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'Sección' }), 'sec-1');
  await userEvent.type(screen.getByRole('textbox', { name: 'Tu mensaje' }), 'Hazme tarjetas{Enter}');
  expect((await screen.findAllByText('Creando tus tarjetas…')).length).toBeGreaterThan(0);
  expect(posts()[0]).toMatchObject({ message: 'Hazme tarjetas', subject: 'Matemáticas', sectionId: 'sec-1', language: 'es' });
  const link = await screen.findByRole('link', { name: 'Abrir en Mi estudio' }, { timeout: 4000 });
  expect(polled).toBe(true);
  expect(link).toHaveAttribute('href', '/estudiante/estudio/st-9');
  expect(screen.getByText('3 de 30 consultas hoy')).toBeInTheDocument();
  expect(screen.getByText('8 tarjetas')).toBeInTheDocument();
});

it('marks hints for open work and shows a free refusal', async () => {
  let n = 0;
  show('/estudiante/agentes', (url, init) => {
    if (url.includes('/student/assistant/turns?chatId=')) return json({ turns: [] });
    if (!(url.endsWith('/student/assistant') && init?.method === 'POST')) return undefined;
    n += 1;
    const { chatId, clientMessageId } = JSON.parse(String(init.body));
    return n === 1
      ? json({ turn: turnOf({ id: 'turn-a', chatId, clientMessageId, message: '¿Cuánto es x?', status: 'done', actions: [action({ intent: 'answer', status: 'completed', result: { answer: { text: 'Piensa qué operación deshace la suma.', sources: [], mode: 'pista' } } })] }), quota: { used: 3, limit: 30 } })
      : json({ turn: turnOf({ id: 'turn-b', chatId, clientMessageId, message: 'Trucos de videojuegos', status: 'failed', errorCode: 'out_of_scope' }), quota: { used: 3, limit: 30 } });
  });
  await userEvent.type(await screen.findByRole('textbox', { name: 'Tu mensaje' }), '¿Cuánto es x?{Enter}');
  expect(await screen.findByText('Piensa qué operación deshace la suma.')).toBeInTheDocument();
  expect(screen.getByText('Pista.')).toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole('button', { name: 'Enviar mensaje' })).toBeDisabled());
  await userEvent.type(screen.getByRole('textbox', { name: 'Tu mensaje' }), 'Trucos de videojuegos{Enter}');
  expect(await screen.findByText(/Puedo ayudarte con preguntas educativas/)).toBeInTheDocument();
});

it('keeps a send refused at the limit with the reason, and Shift+Enter does not send', async () => {
  show('/estudiante/agentes', (url, init) => url.endsWith('/student/assistant') && init?.method === 'POST'
    ? json({ error: 'Alcanzaste el límite', errorCode: 'daily_limit', limitReached: true }, 429) : undefined);
  const input = await screen.findByRole('textbox', { name: 'Tu mensaje' });
  await userEvent.type(input, 'Resumen');
  await userEvent.keyboard('{Shift>}{Enter}{/Shift}');
  expect(posts()).toHaveLength(0);
  await userEvent.click(screen.getByRole('button', { name: 'Enviar mensaje' }));
  expect(await screen.findByText('Llegaste a tu límite de consultas de hoy. Se reinicia a medianoche.', { selector: 'p:not([role])' })).toBeInTheDocument();
  expect(posts()).toHaveLength(1);
});

it('"Pedir ayuda" opens a new chat for the work, with its chip, and every message carries work:<id>', async () => {
  show('/estudiante/agentes?work=a-1&subject=Matem%C3%A1ticas', (url, init) => {
    if (url.includes('/chats/context?')) return json(null);
    if (url.endsWith('/student/work')) return json({ assignments: [{ id: 'a-1', title: 'Ecuaciones: práctica', subject: 'Matemáticas' }], quizzes: [] });
    if (url.endsWith('/student/assistant') && init?.method === 'POST') {
      const body = JSON.parse(String(init.body));
      return json({ turn: turnOf({ chatId: body.chatId, clientMessageId: body.clientMessageId, status: 'done', context: { workId: 'a-1' },
        actions: [action({ intent: 'answer', status: 'completed', result: { answer: { text: 'Piensa en la operación inversa.', sources: [], mode: 'pista' } } })] }), quota: { used: 3, limit: 30 } });
    }
    return undefined;
  });
  expect(await screen.findByText('Sobre: Ecuaciones: práctica')).toBeInTheDocument();
  const input = screen.getByRole('textbox', { name: 'Tu mensaje' });
  expect(input).toHaveValue('¿Me ayudas con este trabajo? Dame una pista para empezar.');
  await userEvent.click(screen.getByRole('button', { name: 'Enviar mensaje' }));
  expect(await screen.findByText('Pista.')).toBeInTheDocument();
  expect(posts()[0]).toMatchObject({ contextKey: 'work:a-1', subject: 'Matemáticas' });
});

it('"Pedir ayuda" on work that already has a chat reopens that chat', async () => {
  const router = show('/estudiante/agentes?work=a-1', url => {
    if (url.includes('/chats/context?')) return json({ id: 'work-chat-1', title: 'Ayuda', agent: 'explica', subject: 'Matemáticas', contextKey: 'work:a-1' });
    if (url.endsWith('/chats/work-chat-1')) return json({ id: 'work-chat-1', title: 'Ayuda', agent: 'explica', subject: 'Matemáticas', contextKey: 'work:a-1', messages: [{ role: 'user', text: '¿Cómo empiezo?' }, { role: 'assistant', text: 'Lee la primera pregunta con calma.' }] });
    if (url.includes('/student/assistant/turns?chatId=')) return json({ turns: [] });
    return undefined;
  });
  expect(await screen.findByText('Lee la primera pregunta con calma.')).toBeInTheDocument();
  await waitFor(() => expect(router.state.location.search).toContain('chat=work-chat-1'));
});

it('sends textbook-only questions until the student allows academic sources, inside the message box', async () => {
  show('/estudiante/agentes', (url, init) => {
    if (!(url.endsWith('/student/assistant') && init?.method === 'POST')) return undefined;
    const { clientMessageId, chatId } = JSON.parse(String(init.body));
    return json({ turn: turnOf({ id: `turn-${clientMessageId}`, chatId, clientMessageId, message: 'Pregunta', status: 'done', actions: [action({ id: `a-${clientMessageId}`, intent: 'answer', status: 'completed',
      result: { answer: { text: `Respuesta ${posts().length}`, sources: [{ libro: 'Libro de prueba', pagina: 12 }], mode: 'respuesta' } } })] }), quota: { used: 3, limit: 30 } });
  });
  const toggle = await screen.findByRole('switch', { name: 'Permitir fuentes académicas' });
  expect(toggle).not.toBeChecked();
  // Inside the message box, next to the send button.
  expect(toggle.closest('form')).toContainElement(screen.getByRole('button', { name: 'Enviar mensaje' }));
  await userEvent.type(screen.getByRole('textbox', { name: 'Tu mensaje' }), 'Primera{Enter}');
  await screen.findByText('Respuesta 1');
  await userEvent.click(toggle);
  await userEvent.type(screen.getByRole('textbox', { name: 'Tu mensaje' }), 'Segunda{Enter}');
  await screen.findByText('Respuesta 2');
  expect(posts().map(body => body.allowExternal)).toEqual([false, true]);
  expect(localStorage.getItem(`arcadia.allowExternal.${account.id}`)).toBe('1');
  // Textbook sources carry no disclaimer.
  expect(screen.queryByRole('note')).not.toBeInTheDocument();
});

it('shows web sources as links, marks the ones outside the library unverified, and only then adds the disclaimer', async () => {
  show('/estudiante/agentes', (url, init) => url.endsWith('/student/assistant') && init?.method === 'POST'
    ? json({ turn: turnOf({ status: 'done', message: '¿Qué es la fotosíntesis?', actions: [action({ intent: 'answer', status: 'completed', result: { answer: { text: 'La fotosíntesis convierte la luz en energía.', mode: 'respuesta', sources: [
      { libro: 'Fotosíntesis | NASA Ciencia', pagina: null, url: 'https://ciencia.nasa.gov/fotosintesis' },
      { libro: 'Apuntes de biología', pagina: null, url: 'https://example.org/apuntes', externa: true },
    ] } } })] }), quota: { used: 2, limit: 30 } })
    : undefined);
  await userEvent.type(await screen.findByRole('textbox', { name: 'Tu mensaje' }), '¿Qué es la fotosíntesis?{Enter}');
  const verified = await screen.findByRole('link', { name: 'Fotosíntesis | NASA Ciencia' });
  expect(verified).toHaveAttribute('href', 'https://ciencia.nasa.gov/fotosintesis');
  expect(verified).toHaveAttribute('target', '_blank');
  expect(verified).toHaveAttribute('rel', 'noopener noreferrer');
  const unverified = screen.getByRole('link', { name: 'Apuntes de biología' });
  expect(unverified.parentElement).toHaveTextContent('Apuntes de biología (sin verificar)');
  expect(verified.parentElement).not.toHaveTextContent('NASA Ciencia (sin verificar)');
  expect(screen.getByRole('note')).toHaveTextContent('fuera de nuestra biblioteca verificada');
  expect(screen.getByRole('note')).toHaveTextContent('La IA puede cometer errores');
});

it('a library answer has links but no disclaimer', async () => {
  show('/estudiante/agentes', (url, init) => url.endsWith('/student/assistant') && init?.method === 'POST'
    ? json({ turn: turnOf({ status: 'done', message: '¿Qué es un ecosistema?', actions: [action({ intent: 'answer', status: 'completed', result: { answer: { text: 'Un ecosistema es…', mode: 'respuesta', sources: [
      { libro: 'Ecosistemas', pagina: null, url: 'https://www.biodiversidad.gob.mx/ecosistemas' },
    ] } } })] }), quota: { used: 2, limit: 30 } })
    : undefined);
  await userEvent.type(await screen.findByRole('textbox', { name: 'Tu mensaje' }), '¿Qué es un ecosistema?{Enter}');
  expect(await screen.findByRole('link', { name: 'Ecosistemas' })).toBeInTheDocument();
  expect(screen.queryByRole('note')).not.toBeInTheDocument();
});

it.each([
  ['not_in_textbooks', /No encontré esto en ninguno de tus libros\. Activa «Permitir fuentes académicas»/],
  ['no_source_found', /No encontré una fuente confiable que responda esto/],
])('explains a %s answer and that no question was used', async (errorCode, message) => {
  show('/estudiante/agentes', (url, init) => url.endsWith('/student/assistant') && init?.method === 'POST'
    ? json({ turn: turnOf({ status: 'done', message: '¿Qué es un polígono?', actions: [action({ intent: 'answer', status: 'failed', errorCode })] }), quota: { used: 2, limit: 30 } })
    : undefined);
  await userEvent.type(await screen.findByRole('textbox', { name: 'Tu mensaje' }), '¿Qué es un polígono?{Enter}');
  expect(await screen.findByText(message)).toBeInTheDocument();
});

it('shows the help lines, not an error, when a message suggests the student is in danger', async () => {
  show('/estudiante/agentes', (url, init) => url.endsWith('/student/assistant') && init?.method === 'POST'
    ? json({ turn: turnOf({ status: 'failed', message: 'Ya no quiero estar aquí', errorCode: 'crisis_support', actions: [] }), quota: { used: 2, limit: 30 } })
    : undefined);
  await userEvent.type(await screen.findByRole('textbox', { name: 'Tu mensaje' }), 'Ya no quiero estar aquí{Enter}');
  const note = await screen.findByRole('note');
  expect(note).toHaveTextContent('Línea de la Vida, 800 911 2000');
  expect(note).toHaveTextContent('llama al 911');
  expect(screen.queryByRole('button', { name: /reintentar/i })).not.toBeInTheDocument();
});

it('explains a refusal when academic sources are off (turns from before the answer flow)', async () => {
  show('/estudiante/agentes', (url, init) => url.endsWith('/student/assistant') && init?.method === 'POST'
    ? json({ turn: turnOf({ status: 'done', message: '¿Qué es un polígono?', actions: [action({ intent: 'answer', status: 'failed', errorCode: 'external_sources_off' })] }), quota: { used: 2, limit: 30 } })
    : undefined);
  await userEvent.type(await screen.findByRole('textbox', { name: 'Tu mensaje' }), '¿Qué es un polígono?{Enter}');
  expect(await screen.findByText(/Activa «Permitir fuentes académicas»/)).toBeInTheDocument();
});
