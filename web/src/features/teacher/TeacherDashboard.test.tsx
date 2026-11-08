import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { I18nProvider } from '@/i18n';
import { teacher, upcomingAssignments } from '@/api/teacher';
import { TeacherDashboard } from './TeacherDashboard';

vi.mock('@/auth', () => ({ useAuth: () => ({ user: { id: 'teacher-test', nombre: 'Ana', apellido: 'Ruiz' }, logout: vi.fn() }) }));
vi.mock('@/api/teacher', async importOriginal => ({ ...await importOriginal<typeof import('@/api/teacher')>(), teacher: { classes: vi.fn(), assignments: vi.fn() } }));
const clients: QueryClient[] = [];
function show(locale: 'es' | 'en' = 'es') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  clients.push(client);
  render(<QueryClientProvider client={client}><I18nProvider locale={locale}><MemoryRouter><TeacherDashboard /></MemoryRouter></I18nProvider></QueryClientProvider>);
}
beforeEach(() => { vi.mocked(teacher.classes).mockReset(); vi.mocked(teacher.assignments).mockReset(); });
afterEach(() => { cleanup(); clients.splice(0).forEach(c => c.clear()); });

it('uses actual class counts and upcoming assignments with preserved route links', async () => {
  vi.mocked(teacher.classes).mockResolvedValue([{ id: 'class-1', subject: 'Lenguajes', grade: 7, group_name: 'A', student_count: 12, active_week: 3 }]);
  vi.mocked(teacher.assignments).mockResolvedValue([{ id: 'task-1', title: 'Ensayo', subject: 'Lenguajes', due_at: Date.now() / 1000 + 86400 }]);
  show();
  expect(await screen.findByText('12 estudiantes')).toBeInTheDocument();
  expect(screen.getByRole('progressbar')).toHaveAttribute('value', '25');
  expect(screen.getByRole('link', { name: /Lenguajes 2° de secundaria · A/ })).toHaveAttribute('href', '/docente/clases/class-1');
  expect(await screen.findByRole('link', { name: /Ensayo/ })).toHaveAttribute('href', '/docente/tareas/task-1');
  expect(screen.queryByRole('link', { name: /Calificar con una rúbrica/ })).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Calificar' })).toHaveAttribute('href', '/docente/calificar');
});

it('puts the assistant first, before what needs attention and the classes', async () => {
  vi.mocked(teacher.classes).mockResolvedValue([{ id: 'class-1', subject: 'Lenguajes', grade: 7, group_name: 'A', student_count: 12, active_week: 3 }]);
  vi.mocked(teacher.assignments).mockResolvedValue([]);
  show();
  await screen.findByText('12 estudiantes');
  const assistant = screen.getByRole('region', { name: '¿Qué te gustaría enseñar hoy?' });
  expect(assistant).toHaveTextContent('Asistente IA');
  expect(screen.getByRole('textbox', { name: 'Tu pregunta' })).toHaveAttribute('placeholder', 'Pide un cuestionario, una tarea, un plan de clase o una explicación…');
  const classes = screen.getByRole('heading', { name: 'Mis clases' });
  expect(assistant.compareDocumentPosition(classes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it('shows English empty states instead of invented classroom data', async () => {
  vi.mocked(teacher.classes).mockResolvedValue([]);
  vi.mocked(teacher.assignments).mockResolvedValue([]);
  show('en');
  expect(await screen.findByText('No classes assigned yet.')).toBeInTheDocument();
  expect(await screen.findByText('You have no assignments with upcoming due dates.')).toBeInTheDocument();
});

it('keeps assignment data visible when classes fail and retries classes', async () => {
  vi.mocked(teacher.classes).mockRejectedValueOnce(new Error('offline')).mockResolvedValue([]);
  vi.mocked(teacher.assignments).mockResolvedValue([]);
  show('en');
  expect(await screen.findByRole('alert')).toHaveTextContent('We couldn’t load');
  expect(await screen.findByText('You have no assignments with upcoming due dates.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('No classes assigned yet.')).toBeInTheDocument();
});

it('excludes undated and past assignments and orders the next three by deadline', () => {
  const items = [null, 9, 50, 30, 20, 40].map((due_at, i) => ({ id: String(i), title: 'Task', subject: 'Math', due_at }));
  expect(upcomingAssignments(items, 10000).map(item => item.due_at)).toEqual([20, 30, 40]);
});
