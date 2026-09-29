import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { db } from '@/mocks/db';
import { renderApp, signIn } from '@/test/render';

const file = (name: string, type = 'application/pdf') => new File(['contenido de prueba'], name, { type });

describe('batch grading (US-01)', () => {
  it('uploads a batch, matches students, grades as a job, and keeps drafts private', async () => {
    signIn('docente@demo.mx');
    renderApp('/docente/tareas/a-1/lote');
    const input = await screen.findByLabelText('Arrastra archivos o haz clic para elegirlos');
    await userEvent.upload(input, [file('martinez_diego_tarea.pdf'), file('foto_tarea.jpg', 'image/jpeg'), file('reyes_emiliano_error.pdf')]);

    const table = await screen.findByRole('table', { name: 'Archivos del lote' });
    await waitFor(() => expect(within(table).getAllByText('Calificado')).toHaveLength(2), { timeout: 12_000 });
    const diegoRow = within(table).getByText('martinez_diego_tarea.pdf').closest('tr')!;
    expect(within(diegoRow).getByText('Diego Martínez López')).toBeInTheDocument();
    expect(within(table).getAllByText('Sin asignar').length).toBeGreaterThan(0);
    expect(within(table).getByText('Letra difícil de leer')).toBeInTheDocument();
    expect(await within(table).findByText(/No se pudo leer el archivo/, {}, { timeout: 8000 })).toBeInTheDocument();

    // Assign the unmatched photo by hand.
    await userEvent.selectOptions(screen.getByLabelText('Asignar a foto_tarea.jpg'), 's-3');
    expect(await screen.findByText('Archivo asignado.')).toBeInTheDocument();

    // Retry the failed file; the others keep their grades.
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar reyes_emiliano_error.pdf' }));
    await waitFor(() => expect(within(table).queryByText(/No se pudo leer el archivo/)).not.toBeInTheDocument(), { timeout: 8000 });

    // Graded files become drafts in review, never released automatically.
    const diego = db.submissions.find((s) => s.assignment_id === 'a-1' && s.student_id === 's-2')!;
    expect(diego.review.status).toBe('draft');
  }, 30_000);

  it('rejects files that are too big or the wrong type', async () => {
    signIn('docente@demo.mx');
    renderApp('/docente/tareas/a-1/lote');
    const input = await screen.findByLabelText('Arrastra archivos o haz clic para elegirlos');
    const big = new File([new Uint8Array(11 * 1024 * 1024)], 'grande.pdf', { type: 'application/pdf' });
    await userEvent.upload(input, [big], { applyAccept: false });
    expect(await screen.findByText('grande.pdf supera 10 MB.')).toBeInTheDocument();
    await userEvent.upload(input, [file('notas.txt', 'text/plain')], { applyAccept: false });
    expect(await screen.findByText(/notas\.txt: tipo de archivo no permitido/)).toBeInTheDocument();
  });

  it('lets a student hand in a file instead of typing', async () => {
    signIn('estudiante@demo.mx');
    renderApp('/estudiante/trabajo/tarea/a-2');
    await userEvent.upload(await screen.findByLabelText('Subir mi trabajo'), file('ortiz_valeria.pdf'));
    await screen.findByText('¿Entregar ortiz_valeria.pdf?');
    await userEvent.click(screen.getAllByRole('button', { name: 'Entregar tarea' }).at(-1)!);
    expect(await screen.findByText('Archivo entregado. Tu docente revisará la calificación.')).toBeInTheDocument();
    expect(await screen.findByText('Tu docente está revisando tu tarea')).toBeInTheDocument();
  });
});
