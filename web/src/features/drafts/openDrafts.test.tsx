import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { buildRoutes, Providers } from '@/app/App';
import { tokenStore } from '@/api';
import type { AssessmentDraft } from '@/api';

const user = { id: 'teacher-fixture', nombre: 'Ana', apellido: 'Ruiz', email: 'teacher@example.test', role: 'docente', schoolId: 'school-fixture', schoolName: 'School' };
const cls = { id: 'class-1', grade: 7, group_name: 'A', subject: 'Lenguajes', student_count: 4, day_of_week: 1, start_time: '09:00', end_time: '10:00' };
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const path = (input: RequestInfo | URL) => new URL(String(input)).pathname;

const assignmentDraft: AssessmentDraft = {
  id: 'draft-a', kind: 'tarea', classId: cls.id, status: 'draft', origin: 'assistant', revision: 3, title: 'Fractions practice',
  createdAt: 1, updatedAt: 1, published: null,
  content: {
    version: 1, title: 'Fractions practice', instructions: 'Answer each question.', assignmentType: 'qa', maxScore: 20, dueAt: null, unitId: 'unit-1',
    questions: [{ type: 'open', text: 'What is a fraction?', points: 10 }], fuentes: [], generation: { topic: 'Fractions' },
  },
};
const quizDraft: AssessmentDraft = {
  id: 'draft-q', kind: 'cuestionario', classId: cls.id, status: 'draft', origin: 'assistant', revision: 1, title: 'Triangles',
  createdAt: 1, updatedAt: 1, published: null,
  content: { version: 1, title: 'Triangles', questions: [{ pregunta: 'Angles in a triangle add up to?', opciones: ['90', '180'], respuesta: '180', explicacion: '' }], timeLimitMinutes: null },
};

let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;
let router: ReturnType<typeof createMemoryRouter>;
let client: QueryClient;

function show(url: string, drafts: Record<string, AssessmentDraft>, extra?: (url: string, init?: RequestInit) => Response | undefined) {
  fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input, init) => {
    const url = path(input);
    const handled = extra?.(url, init);
    if (handled) return handled;
    if (url.endsWith('/auth/me')) return json(user);
    if (url.endsWith('/teacher/classes')) return json([cls]);
    if (url.endsWith('/curriculum')) return json({ classId: cls.id, grade: 7, subject: cls.subject, subjectChunkCount: 1, books: [] });
    const draft = Object.values(drafts).find(d => url.endsWith(`/teacher/drafts/${d.id}`));
    if (draft && (!init?.method || init.method === 'GET')) return json(draft);
    return json({ error: 'Unavailable' }, 404);
  });
  vi.stubGlobal('fetch', fetchMock);
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } });
  router = createMemoryRouter(buildRoutes(), { initialEntries: [url] });
  render(<Providers client={client}><RouterProvider router={router} /></Providers>);
}
const bodyOf = (url: string, method = 'POST') => {
  const call = fetchMock.mock.calls.find(([input, init]) => path(input).endsWith(url) && init?.method === method);
  return call ? JSON.parse(String(call[1]?.body)) : undefined;
};

beforeEach(() => {
  localStorage.clear(); localStorage.setItem('arcadia.lang', 'en'); tokenStore.set('test-session');
  localStorage.setItem('arcadia.user.v3', JSON.stringify(user));
  vi.stubGlobal('scrollTo', vi.fn());
  const NativeRequest = globalThis.Request;
  vi.stubGlobal('Request', class extends NativeRequest { constructor(input: RequestInfo | URL, init?: RequestInit) { super(input, { ...init, signal: undefined }); } });
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
});
afterEach(() => { router.dispose(); client.clear(); tokenStore.clear(); vi.unstubAllGlobals(); });

it('opens an assistant draft at the review step and publishes it with the draft id', async () => {
  show('/docente/tareas/nueva?draft=draft-a&from=assistant', { a: assignmentDraft }, (url, init) =>
    url.endsWith('/teacher/assignments') && init?.method === 'POST' ? json({ id: 'published-1' }) : undefined);
  expect(await screen.findByRole('heading', { name: 'Assignment preview' })).toBeInTheDocument();
  expect(screen.getByText('The assistant created this draft. Review it before publishing.')).toBeInTheDocument();
  expect(screen.getByText('What is a fraction?')).toBeInTheDocument();
  expect(screen.getByLabelText('Instructions for students')).toHaveValue('Answer each question.');
  expect(screen.getByRole('link', { name: /AI assistant/ })).toHaveAttribute('href', '/docente/ia');
  await userEvent.click(screen.getByRole('button', { name: /^Publish/ }));
  await waitFor(() => expect(router.state.location.pathname).toBe('/docente/tareas/published-1'));
  expect(bodyOf('/teacher/assignments')).toMatchObject({ draftId: 'draft-a', classId: cls.id, title: 'Fractions practice', unitId: 'unit-1', maxScore: 20 });
});

it('saves wizard edits back to the draft with its revision', async () => {
  show('/docente/tareas/nueva?draft=draft-a', { a: assignmentDraft }, (url, init) =>
    url.endsWith('/teacher/drafts/draft-a') && init?.method === 'PUT' ? json({ ...assignmentDraft, revision: 4 }) : undefined);
  const instructions = await screen.findByLabelText('Instructions for students');
  await userEvent.clear(instructions);
  await userEvent.type(instructions, 'Show your work.');
  await userEvent.click(screen.getByRole('button', { name: 'Save draft' }));
  expect(await screen.findByText('Draft saved.')).toBeInTheDocument();
  expect(bodyOf('/teacher/drafts/draft-a', 'PUT')).toMatchObject({
    revision: 3, classId: cls.id,
    content: { version: 1, instructions: 'Show your work.', questions: [{ type: 'open', text: 'What is a fraction?', points: 10 }], generation: { topic: 'Fractions' } },
  });
});

it('refuses a draft whose class is gone instead of switching classes', async () => {
  show('/docente/tareas/nueva?draft=draft-a', { a: { ...assignmentDraft, classId: 'class-gone' } });
  expect(await screen.findByRole('heading', { name: "This draft can't be opened" })).toBeInTheDocument();
  expect(screen.getByText(/no longer in your list/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Publish/ })).not.toBeInTheDocument();
});

it('points a published draft to what was published', async () => {
  show('/docente/tareas/nueva?draft=draft-a', { a: { ...assignmentDraft, status: 'published', published: { kind: 'assignment', id: 'a-9' } } });
  expect(await screen.findByRole('heading', { name: 'This draft was already published' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Open what was published' })).toHaveAttribute('href', '/docente/tareas/a-9');
});

it('opens a quiz draft with its questions and publishes it with the draft id', async () => {
  show('/docente/quizzes/nuevo?draft=draft-q', { q: quizDraft }, (url, init) =>
    url.endsWith('/quizzes/publish') && init?.method === 'POST' ? json({ id: 'quiz-7', title: 'Quiz 7' }) : undefined);
  expect(await screen.findByLabelText('Question 1')).toHaveValue('Angles in a triangle add up to?');
  expect(screen.getByLabelText('Question 1 · Correct answer')).toHaveValue('180');
  await userEvent.click(screen.getByRole('button', { name: 'Publish quiz' }));
  await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Publish quiz' }));
  await waitFor(() => expect(router.state.location.pathname).toBe('/docente/quizzes/quiz-7'));
  expect(bodyOf('/quizzes/publish')).toMatchObject({ classId: cls.id, draftId: 'draft-q', questions: [{ respuesta: '180' }] });
});

it('does not open a quiz draft in the assignment wizard', async () => {
  show('/docente/tareas/nueva?draft=draft-q', { q: quizDraft });
  expect(await screen.findByText('This draft is for a different kind of activity.')).toBeInTheDocument();
});
