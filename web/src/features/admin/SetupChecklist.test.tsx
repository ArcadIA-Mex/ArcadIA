import { cleanup, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { admin } from '@/api';
import { I18nProvider } from '@/i18n';
import { SetupChecklist } from './SetupChecklist';

vi.mock('@/api', async importOriginal => ({ ...await importOriginal<typeof import('@/api')>(), admin: { users: vi.fn(), classes: vi.fn(), inviteCodes: vi.fn(), limits: vi.fn() } }));
const clients: QueryClient[] = [];
afterEach(() => { cleanup(); clients.splice(0).forEach(c => c.clear()); });

it('shows progress and sends the admin to the next unfinished step', async () => {
  vi.mocked(admin.users).mockResolvedValue([{ id: 't1', role: 'docente', is_active: 1, email: 't@x.mx', nombre: 'Ana', apellido: '', grade: null, group_name: null, created_at: 0, last_login: null }]);
  vi.mocked(admin.classes).mockResolvedValue([{ id: 'c1', grade: 7, group_name: 'A', subject: 'Ciencias', is_active: 1, teacher_id: 't1', teacher_nombre: 'Ana', teacher_apellido: '', student_count: 0, day_of_week: null, start_time: null }]);
  vi.mocked(admin.inviteCodes).mockResolvedValue([]);
  vi.mocked(admin.limits).mockResolvedValue([]);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  clients.push(client);
  render(<QueryClientProvider client={client}><I18nProvider locale="es"><MemoryRouter><SetupChecklist activeUsers={0} /></MemoryRouter></I18nProvider></QueryClientProvider>);
  const card = await screen.findByRole('region', { name: 'Configura tu escuela' });
  expect(within(card).getByText('2 de 6 pasos listos')).toBeInTheDocument();
  expect(within(card).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '2');
  expect(within(card).getByRole('link', { name: /Siguiente paso/ })).toHaveAttribute('href', '/admin/clases/c1');
  expect(within(card).getByRole('link', { name: /Define los horarios.*1 clase sin horario.*Pendiente/ })).toHaveAttribute('href', '/admin/clases/c1');
  expect(within(card).getByRole('link', { name: /Invita a tus estudiantes.*Genera códigos/ })).toHaveAttribute('href', '/admin/usuarios');
});
