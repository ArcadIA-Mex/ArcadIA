import { cleanup, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { student } from '@/api';
import { I18nProvider } from '@/i18n';
import { TodayCard } from './TodayCard';

vi.mock('@/api', async importOriginal => ({ ...await importOriginal<typeof import('@/api')>(), student: { schedule: vi.fn(), work: vi.fn() } }));
const clients: QueryClient[] = [];
afterEach(() => { cleanup(); clients.splice(0).forEach(c => c.clear()); vi.useRealTimers(); });

it('shows today classes and late or due-today work', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 9, 26, 10, 0)); // Monday
  const at = (day: number, h: number) => Math.floor(new Date(2026, 9, day, h).getTime() / 1000);
  vi.mocked(student.schedule).mockResolvedValue([{ id: 'c1', grade: 7, group_name: 'A', subject: 'Ciencias', student_count: 1, is_active: 1, day_of_week: 1, start_time: '08:00', end_time: '08:50', teacher_nombre: 'Laura', teacher_apellido: 'García' }]);
  vi.mocked(student.work).mockResolvedValue({ quizzes: [], assignments: [
    { id: 'a1', title: 'Ensayo', subject: 'Lenguajes', grade: 7, instructions: '', due_at: at(25, 18), created_at: 0, teacher_nombre: '', teacher_apellido: '', submission_id: null, status: null, score: null, submitted_at: null },
    { id: 'a2', title: 'Mapa', subject: 'Historia', grade: 7, instructions: '', due_at: at(27, 18), created_at: 0, teacher_nombre: '', teacher_apellido: '', submission_id: null, status: null, score: null, submitted_at: null },
  ] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  clients.push(client);
  render(<QueryClientProvider client={client}><I18nProvider locale="es"><MemoryRouter><TodayCard /></MemoryRouter></I18nProvider></QueryClientProvider>);
  const card = await screen.findByRole('region', { name: 'Para hoy' });
  expect(within(card).getByRole('link', { name: /08:00–08:50.*Ciencias.*Laura García/ })).toHaveAttribute('href', '/estudiante/materias/Ciencias');
  expect(within(card).getByRole('link', { name: /Ensayo.*Atrasada/ })).toHaveAttribute('href', '/estudiante/trabajo/tarea/a1');
  expect(within(card).queryByText('Mapa')).not.toBeInTheDocument();
});
