import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { buildRoutes, Providers } from '@/app/App';
import { tokenStore } from '@/api';

const student = { id: 'student-fixture', nombre: 'Luis', apellido: 'Pérez', email: 'student@example.test', role: 'estudiante', schoolId: 'school-fixture', schoolName: 'School' };
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;
let router: ReturnType<typeof createMemoryRouter>;
let client: QueryClient;

beforeEach(() => {
  localStorage.clear(); sessionStorage.clear(); tokenStore.set('test-session');
  localStorage.setItem('arcadia.user.v3', JSON.stringify(student));
  vi.stubGlobal('scrollTo', vi.fn());
  const NativeRequest = globalThis.Request;
  vi.stubGlobal('Request', class extends NativeRequest { constructor(input: RequestInfo | URL, init?: RequestInit) { super(input, { ...init, signal: undefined }); } });
  fetchMock = vi.fn<typeof fetch>().mockImplementation(async input => {
    const url = String(input);
    if (url.endsWith('/auth/me')) return json(student);
    if (url.endsWith('/student/limits')) return json({ dailyLimit: 30, promptsUsedToday: 0, isEnabled: true });
    if (url.includes('/chats?offset=')) return json({ items: [], nextOffset: null });
    if (url.endsWith('/student/agent')) return json({ respuesta: 'Un triángulo tiene tres lados.', dailyLimit: 30, promptsUsedToday: 1 });
    return json([]);
  });
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { router.dispose(); client.clear(); tokenStore.clear(); vi.unstubAllGlobals(); });

it('gives students their own assistant with no teacher controls or teacher calls', async () => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } });
  router = createMemoryRouter(buildRoutes(), { initialEntries: ['/estudiante/agentes'] });
  render(<Providers client={client}><RouterProvider router={router} /></Providers>);
  expect(await screen.findByRole('heading', { level: 1, name: '¿Qué te gustaría aprender hoy?' })).toBeInTheDocument();
  await userEvent.type(screen.getByRole('textbox', { name: 'Tu pregunta' }), '¿Qué es un triángulo?');
  await userEvent.click(screen.getByRole('button', { name: 'Enviar mensaje' }));
  expect(await screen.findByText('Un triángulo tiene tres lados.')).toBeInTheDocument();

  expect(screen.queryByRole('combobox', { name: 'Clase' })).not.toBeInTheDocument();
  expect(screen.queryByRole('combobox', { name: 'Clase del mensaje' })).not.toBeInTheDocument();
  expect(screen.queryByText('Preguntas de estudiantes')).not.toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Asistente de aprendizaje' })).toBeInTheDocument();
  await waitFor(() => expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/student/agent'))).toHaveLength(1));
  const urls = fetchMock.mock.calls.map(([url]) => String(url));
  expect(urls.filter(url => url.includes('/api/teacher/'))).toEqual([]);
  const body = JSON.parse(String(fetchMock.mock.calls.find(([url]) => String(url).endsWith('/student/agent'))![1]!.body));
  expect(body).not.toHaveProperty('classId');
});
