import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { buildRoutes, Providers } from '@/app/App';
import { tokenStore } from '@/api';
import { passClickThrottle } from '@/test/clickThrottle';

// Pins the mass grading page's behavior: the setup wizard, file rules, rubric confirmation,
// assignment creation, one upload per paper, and matching on the progress view.

const user = { id: 'teacher-fixture', nombre: 'Ana', apellido: 'Ruiz', email: 'teacher@example.test', role: 'docente', schoolId: 'school-fixture', schoolName: 'School' };
const cls = { id: 'class-1', grade: 7, group_name: 'A', subject: 'Lenguajes', student_count: 4, day_of_week: 1, start_time: '09:00', end_time: '10:00' };
const rubric = 'Accuracy of the answer';
const plan = { version: 1, source: rubric, maxScore: 100, mode: 'points', criteria: [{ id: 'c1', label: 'Accuracy', source: rubric, maxPoints: 100, levels: [] }], rules: [], questions: [] };

const clients: QueryClient[] = [];
const routers: ReturnType<typeof createMemoryRouter>[] = [];
let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;
let progress: unknown;
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const path = (input: RequestInfo | URL) => new URL(String(input)).pathname;
const calls = (method: string, suffix: string) => fetchMock.mock.calls
  .filter(([input, init]) => (init?.method ?? 'GET') === method && path(input).endsWith(suffix))
  .map(([, init]) => (init?.body ? JSON.parse(String(init.body)) : undefined));

function show(url: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } }); clients.push(client);
  const router = createMemoryRouter(buildRoutes(), { initialEntries: [url] }); routers.push(router);
  render(<Providers client={client}><RouterProvider router={router} /></Providers>);
  return router;
}

beforeEach(() => {
  localStorage.clear(); localStorage.setItem('arcadia.lang', 'en'); tokenStore.set('test-session');
  localStorage.setItem('arcadia.user.v3', JSON.stringify(user));
  progress = { canUpload: true, documents: [], unassigned: [] };
  fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
    const url = path(input);
    const method = init?.method ?? 'GET';
    if (url.endsWith('/auth/me')) return json(user);
    if (url.endsWith('/teacher/classes')) return json([cls]);
    if (url.endsWith('/rubric/interpret')) return json(plan);
    if (url.endsWith('/teacher/assignments') && method === 'POST') return json({ id: 'a9' });
    if (url.endsWith('/files') && method === 'POST') return json({ id: 'x' }, 201);
    if (url.endsWith('/grade-status')) return json({ matchingActive: false, submissions: [] });
    if (/\/mass-grading\/a\d$/.test(url) && method === 'GET') return json(progress);
    if (url.includes('/mass-grading/')) return json({ ok: true, queued: 1 });
    return json({ error: 'Unavailable' }, 404);
  });
  vi.stubGlobal('fetch', fetchMock); vi.stubGlobal('scrollTo', vi.fn());
  const NativeRequest = globalThis.Request;
  vi.stubGlobal('Request', class extends NativeRequest { constructor(input: RequestInfo | URL, init?: RequestInit) { super(input, { ...init, signal: undefined }); } });
});
afterEach(() => { cleanup(); routers.splice(0).forEach(r => r.dispose()); clients.splice(0).forEach(c => c.clear()); tokenStore.clear(); vi.unstubAllGlobals(); });

const pdf = (name: string, body = 'paper') => new File([body], name, { type: 'application/pdf' });

it('walks the setup wizard, creates the assignment and uploads each paper once', async () => {
  const router = show('/docente/calificar/subir');
  expect(await screen.findByRole('heading', { name: '1. Basic setup' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
  expect(screen.getByText('Choose a class and enter a title.')).toBeInTheDocument();
  await userEvent.type(screen.getByLabelText(/Assignment title/), 'Essay');
  passClickThrottle();
  await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
  expect(screen.getByText('Select a class.')).toBeInTheDocument();
  await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'Class' }), 'class-1');
  await userEvent.type(screen.getByLabelText(/Instructions/), 'Explain the water cycle.');
  passClickThrottle();
  await userEvent.click(screen.getByRole('button', { name: 'Continue' }));

  expect(await screen.findByRole('heading', { name: '2. Content' })).toBeInTheDocument();
  passClickThrottle();
  await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
  expect(screen.getByText('Choose papers to upload.')).toBeInTheDocument();
  const papers = screen.getByLabelText('Choose files or drag them here.');
  await userEvent.upload(papers, [pdf('empty.pdf', '')]);
  expect(screen.getByText('Use PDF, PNG or JPEG files, up to 10 MB each.')).toBeInTheDocument();
  await userEvent.upload(papers, [pdf('ana.pdf'), pdf('luis.pdf'), pdf('extra.pdf')]);
  const list = screen.getByRole('region', { name: 'Selected files' });
  expect(within(list).getAllByText('Ready')).toHaveLength(3);
  await userEvent.click(within(list).getByRole('button', { name: 'Remove extra.pdf' }));
  expect(within(list).queryByText('extra.pdf')).not.toBeInTheDocument();
  passClickThrottle();
  await userEvent.click(screen.getByRole('button', { name: 'Continue' }));

  expect(await screen.findByRole('heading', { name: '3. Review & upload' })).toBeInTheDocument();
  expect(screen.getByText('2 papers · 100 points')).toBeInTheDocument();
  // The same button as Continue, relabelled: a double click on Continue must not upload.
  passClickThrottle();
  await userEvent.click(screen.getByRole('button', { name: 'Upload assignments' }));
  expect(screen.getByText('Enter or upload a grading rubric.')).toBeInTheDocument();
  await userEvent.type(screen.getByLabelText(/Criteria/), rubric);
  passClickThrottle();
  await userEvent.click(screen.getByRole('button', { name: 'Upload assignments' }));
  expect(screen.getByText(/Review and confirm the rubric interpretation/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Interpret rubric' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Confirm interpretation' }));
  expect(await screen.findByText('Interpretation confirmed.')).toBeInTheDocument();
  passClickThrottle();
  await userEvent.click(screen.getByRole('button', { name: 'Upload assignments' }));

  await waitFor(() => expect(calls('POST', '/mass-grading/a9/files')).toHaveLength(2));
  expect(calls('POST', '/teacher/assignments')).toEqual([{
    classId: 'class-1', title: 'Essay', rubric, rubricPlan: plan, instructions: 'Explain the water cycle.', assignmentType: 'upload', maxScore: 100,
  }]);
  const uploads = calls('POST', '/mass-grading/a9/files');
  expect(uploads.map(body => body.file.filename)).toEqual(['ana.pdf', 'luis.pdf']);
  expect(atob(uploads[0].file.file_data)).toBe('paper');
  expect(new Set(uploads.map(body => body.id)).size).toBe(2);
  await waitFor(() => expect(router.state.location.search).toBe('?assignment=a9'));
  expect(await screen.findByRole('heading', { name: 'Upload progress' })).toBeInTheDocument();
});

it('shows matching progress, matches an uncertain paper and retries failed matching', async () => {
  progress = {
    canUpload: true,
    documents: [
      { id: 'p1', filename: 'ana.pdf', status: 'error', error_message: 'mass_name_uncertain', student_name: null },
      { id: 'p2', filename: 'luis.pdf', status: 'graded', error_message: null, student_name: 's2', assigned_name: 'Luis Paz' },
    ],
    unassigned: [{ id: 's1', nombre: 'Ana', apellido: 'Ruiz' }],
  };
  show('/docente/calificar/subir?assignment=a1');
  expect(await screen.findByRole('heading', { name: 'Processing papers (1/2 assigned)' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Students without an assigned paper (1)' })).toBeInTheDocument();
  expect(within(screen.getByRole('region', { name: 'Unassigned students' })).getByText('Ana Ruiz')).toBeInTheDocument();
  expect(screen.getByText('Luis Paz')).toBeInTheDocument();
  expect(screen.getByText('Assigned — review grade')).toBeInTheDocument();
  expect(screen.getByText('Needs teacher review')).toBeInTheDocument();
  expect(screen.getByText('Review the name and select the correct student.')).toBeInTheDocument();
  expect(screen.getAllByRole('button', { name: 'Remove paper' })).toHaveLength(1);

  await userEvent.click(screen.getByRole('button', { name: 'Retry failed matching' }));
  await waitFor(() => expect(calls('POST', '/mass-grading/a1/retry')).toEqual([{}]));

  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Match to student' }), 's1');
  await userEvent.click(screen.getByRole('button', { name: 'Assign and queue grading' }));
  await waitFor(() => expect(calls('POST', '/mass-grading/papers/p1/match')).toEqual([{ studentId: 's1' }]));

  await userEvent.click(screen.getByRole('button', { name: 'Remove paper' }));
  await waitFor(() => expect(calls('POST', '/mass-grading/papers/p1/hide')).toHaveLength(1));
});

it('sends the teacher to set up a rubric when the assignment cannot take uploads', async () => {
  progress = { canUpload: false, documents: [], unassigned: [] };
  show('/docente/calificar/subir?assignment=a1');
  expect(await screen.findByRole('link', { name: 'Set up grading rubric' })).toHaveAttribute('href', '/docente/tareas/a1');
  expect(screen.queryByLabelText('Choose files or drag them here.')).not.toBeInTheDocument();
});
