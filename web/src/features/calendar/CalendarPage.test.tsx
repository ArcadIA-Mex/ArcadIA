import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { tokenStore } from '@/api';
import { Providers, buildRoutes } from '@/app/App';
const user = { id: 'calendar-teacher', nombre: 'Ana', apellido: 'Ruiz', email: 'teacher@example.test', role: 'docente', schoolId: 'school-calendar' };
const cls = { id: 'math', grade: 7, group_name: 'A', subject: 'Matemáticas', student_count: 4, is_active: 1, day_of_week: 1, start_time: '08:00', end_time: '09:00' };
const assignment = { id: 'assignment-1', grade: 7, group_name: 'A', subject: cls.subject, title: 'Fracciones', instructions: '', due_at: Date.parse('2026-11-03T00:00:00Z') / 1000, created_at: 0, pending_count: 2, submission_count: 2 };
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const clients: QueryClient[] = [];
const routers: ReturnType<typeof createMemoryRouter>[] = [];
let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;
function show() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  clients.push(client);
  const router = createMemoryRouter(buildRoutes(), { initialEntries: ['/docente/calendario'] });
  routers.push(router);
  render(<Providers client={client}><RouterProvider router={router} /></Providers>);
  return client;
}
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-11-02T18:00:00Z'));
  localStorage.clear(); localStorage.setItem('arcadia.lang', 'es'); localStorage.setItem('arcadia.user.v3', JSON.stringify(user)); tokenStore.set('dummy-calendar-session');
  fetchMock = vi.fn<typeof fetch>().mockImplementation(async input => {
    const path = new URL(String(input)).pathname;
    if (path.endsWith('/auth/me')) return json(user);
    if (path.endsWith('/teacher/classes')) return json([cls, { ...cls, id: 'history', subject: 'Historia', day_of_week: 2 }]);
    if (path.endsWith('/teacher/assignments')) return json([assignment, { ...assignment, id: 'assignment-2', subject: 'Historia', title: 'Independencia', due_at: null, pending_count: 3 }]);
    return json({ error: 'Not found' }, 404);
  });
  vi.stubGlobal('fetch', fetchMock); vi.stubGlobal('scrollTo', vi.fn());
});
afterEach(() => { cleanup(); routers.splice(0).forEach(router => router.dispose()); clients.splice(0).forEach(client => client.clear()); tokenStore.clear(); vi.unstubAllGlobals(); vi.useRealTimers(); });
it('links sources, filters reviews and refreshes the queue after a teacher mutation', async () => {
  const client = show();
  const reviews = await screen.findByRole('complementary', { name: 'Por revisar' });
  expect(await within(reviews).findByText('Entregas pendientes: 5')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /08:00.*Clase programada.*Matemáticas/ })).toHaveAttribute('href', '/docente/clases/math');
  expect(screen.getByRole('link', { name: /18:00.*Fecha de entrega.*Fracciones/ })).toHaveAttribute('href', '/docente/tareas/assignment-1');
  fireEvent.change(screen.getByLabelText('Clase'), { target: { value: JSON.stringify([7, 'A', 'Matemáticas']) } });
  expect(within(reviews).queryByText('Independencia')).not.toBeInTheDocument();
  expect(within(reviews).getAllByText('Entregas pendientes: 2')).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: 'Semana siguiente' }));
  expect(screen.queryByRole('link', { name: /Fecha de entrega.*Fracciones/ })).not.toBeInTheDocument();
  expect(within(reviews).getByRole('link', { name: /Fracciones/ })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Hoy' }));
  const base = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async (input, init) => new URL(String(input)).pathname.endsWith('/teacher/assignments') ? json([{ ...assignment, pending_count: 0 }]) : base(input, init));
  await client.invalidateQueries({ queryKey: ['teacher'] });
  expect(await within(reviews).findByText('No tienes entregas por revisar')).toBeInTheDocument();
  fetchMock.mockImplementation(async (input, init) => new URL(String(input)).pathname.endsWith('/teacher/classes') ? json([]) : new URL(String(input)).pathname.endsWith('/teacher/assignments') ? json([]) : base(input, init));
  await client.invalidateQueries({ queryKey: ['teacher'] });
  await waitFor(() => expect(screen.getByLabelText('Clase')).toHaveValue(''));
  expect(client.getQueryCache().findAll({ queryKey: ['teacher', 'assignments'] }).map(query => query.queryKey)).toEqual([['teacher', 'assignments', 'calendar', user.schoolId, user.id]]);
});
it('shows a retry rather than claiming a failed request is an empty calendar', async () => {
  const base = fetchMock.getMockImplementation()!;
  fetchMock.mockImplementation(async (input, init) => new URL(String(input)).pathname.endsWith('/teacher/assignments') ? json({ error: 'Unavailable' }, 503) : base(input, init));
  show();
  expect(await screen.findByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  expect(screen.queryByText('No tienes entregas por revisar')).not.toBeInTheDocument();
  fetchMock.mockImplementation(base); fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
  expect(await screen.findByRole('complementary', { name: 'Por revisar' })).toBeInTheDocument();
});
it('blocks student access before requesting teacher data', async () => {
  localStorage.setItem('arcadia.user.v3', JSON.stringify({ ...user, role: 'estudiante' }));
  fetchMock.mockResolvedValue(json({ ...user, role: 'estudiante' })); show();
  await waitFor(() => expect(routers[0]?.state.location.pathname).toBe('/estudiante'));
  expect(fetchMock.mock.calls.some(([input]) => String(input).includes('/api/teacher/'))).toBe(false);
});
