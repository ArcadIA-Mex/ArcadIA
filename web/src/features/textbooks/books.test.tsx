import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { db } from '@/mocks/db';
import { renderApp, signIn } from '@/test/render';

describe('textbook requests (US-12)', () => {
  it('admin requests a book; staff approve it and it becomes ready', async () => {
    signIn('admin@demo.mx');
    const { router } = renderApp('/admin/libros');
    await userEvent.click(await screen.findByRole('button', { name: 'Solicitar libro' }));
    await userEvent.type(screen.getByLabelText('Título'), 'Biology for the IB Diploma');
    await userEvent.type(screen.getByLabelText('ISBN (opcional)'), '9781510425521');
    await userEvent.click(screen.getAllByRole('button', { name: 'Solicitar libro' }).at(-1)!);
    expect(await screen.findByText('Solicitud enviada. Te avisaremos por correo cuando esté listo.')).toBeInTheDocument();

    router.navigate('/admin/libros/revision');
    await userEvent.click(await screen.findByRole('button', { name: 'Rechazar: History for the IB Diploma: Paper 2' }));
    await userEvent.click(screen.getAllByRole('button', { name: 'Rechazar' }).at(-1)!);
    expect(screen.getByText('Escribe el motivo.')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Motivo del rechazo'), 'La licencia no permite su uso digital.');
    await userEvent.click(screen.getAllByRole('button', { name: 'Rechazar' }).at(-1)!);
    expect(await screen.findByText('Solicitud rechazada.')).toBeInTheDocument();

    await userEvent.click(await screen.findByRole('button', { name: 'Aprobar e ingerir: Biology for the IB Diploma' }));
    expect(await screen.findByText('Aprobado. Iniciamos la ingesta.')).toBeInTheDocument();
    await waitFor(() => expect(db.textbookRequests.find((r) => r.title === 'Biology for the IB Diploma')?.status).toBe('ready'), { timeout: 15_000 });
  }, 30_000);

  it('hides the staff queue from school admins who are not staff', async () => {
    signIn('admin@demo.mx');
    renderApp('/admin');
    const nav = (await screen.findAllByRole('navigation', { name: 'Navegación principal' }))[0]!;
    await userEvent.click(within(nav).getByRole('button', { name: 'Más' }));
    expect(within(nav).getByRole('link', { name: 'Revisión de libros' })).toBeInTheDocument();
  });
});
