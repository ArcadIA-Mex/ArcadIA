import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { API_URL } from '@/lib/env';
import { server } from '@/mocks/server';
import userEvent from '@testing-library/user-event';
import { enableFeatures, renderApp, signIn } from '@/test/render';

// Most of these screens are 'soon' for pilot schools; test them as a school that has them on.
beforeEach(() => enableFeatures());

describe('teacher trends and pedagogy', () => {
  it('shows the daily chart with a table view and the friction clusters', async () => {
    signIn('docente@demo.mx');
    renderApp('/docente/tendencias');
    expect(await screen.findByRole('group', { name: 'Preguntas por día en el periodo' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Ver como tabla' }));
    expect(screen.getByRole('table', { name: 'Preguntas por día en el periodo' })).toBeInTheDocument();
    expect(await screen.findByText('Despejar la incógnita')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Actualizar análisis' }));
    expect(await screen.findByText('Análisis actualizado con 64 preguntas.')).toBeInTheDocument();
  });
});

describe('teacher group limits', () => {
  it('cannot exceed the school cap', async () => {
    signIn('docente@demo.mx');
    renderApp('/docente/limites');
    const daily = await screen.findByLabelText('Preguntas al día (2° de secundaria B)');
    await userEvent.clear(daily);
    await userEvent.type(daily, '45');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar 2° de secundaria B' }));
    expect(await screen.findByText(/No puedes superar el límite de la escuela/)).toBeInTheDocument();
    await userEvent.clear(daily);
    await userEvent.type(daily, '20');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar 2° de secundaria B' }));
    expect(await screen.findByText('Límite actualizado.')).toBeInTheDocument();
  });
});

describe('what my students ask (US-06)', () => {
  it('lists top topics per unit with anonymised examples', async () => {
    signIn('docente@demo.mx');
    renderApp('/docente/preguntas');
    expect(await screen.findByRole('heading', { name: 'Ecuaciones lineales' })).toBeInTheDocument();
    const examples = screen.getAllByRole('list', { name: 'Ejemplos' });
    expect(examples.length).toBeGreaterThan(0);
    expect(within(examples[0]!).getAllByRole('listitem').length).toBeLessThanOrEqual(3);
    // No student names appear anywhere on the page.
    for (const name of ['Valeria', 'Diego', 'Ximena', 'Emiliano']) expect(screen.queryByText(new RegExp(name))).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Últimos 30 días' }));
    expect(await screen.findByRole('heading', { name: 'Ecuaciones lineales' })).toBeInTheDocument();
  });
});

describe('what my students ask: thin data', () => {
  it('says there is not enough data for a unit under 10 prompts', async () => {
    server.use(
      http.get(`${API_URL}/api/teacher/topics`, () =>
        HttpResponse.json({ refreshed_at: 1_760_000_000, units: [{ unit_id: 'u', unit_name: 'La célula', prompt_count: 4, topics: [] }] }),
      ),
    );
    signIn('docente@demo.mx');
    renderApp('/docente/preguntas');
    expect(await screen.findByText(/No hay suficientes datos todavía/)).toBeInTheDocument();
  });
});

describe('school learning insights (US-07)', () => {
  it('shows volume, Bloom depth, and hides small groups', async () => {
    signIn('admin@demo.mx');
    renderApp('/admin/aprendizaje');
    expect(await screen.findByRole('group', { name: 'Preguntas por nivel de la taxonomía de Bloom' })).toBeInTheDocument();
    expect(screen.getByText(/de las preguntas van más allá de recordar datos/)).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Preguntas por grado y materia, con las unidades más consultadas' })).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Grado'), '8');
    await waitFor(() => expect(screen.getByText(/grupos con menos de 5 estudiantes se ocultan/)).toBeInTheDocument());
  });
});

describe('lesson plans (US-11)', () => {
  it('generates a timed plan, regenerates one line, saves and exports to Word', async () => {
    const createObjectURL = vi.fn(() => 'blob:lesson');
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL: revoke });
    signIn('docente@demo.mx');
    renderApp('/docente/lecciones');
    await userEvent.click(await screen.findByRole('button', { name: /Despejar una incógnita/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Generar plan' }));
    expect(await screen.findByRole('heading', { name: 'Despejar una incógnita', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('Los tiempos suman 50 de 50 minutos.')).toBeInTheDocument();
    expect(screen.getAllByText(/Saberes y pensamiento científico\. Segundo grado, pág\. \d+/).length).toBeGreaterThan(0);

    const line = screen.getByLabelText('Inicio, línea 1') as HTMLTextAreaElement;
    const before = line.value;
    await userEvent.click(screen.getByRole('button', { name: 'Regenerar línea: Inicio, línea 1' }));
    await waitFor(() => expect((screen.getByLabelText('Inicio, línea 1') as HTMLTextAreaElement).value).not.toBe(before));

    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByText('Plan guardado.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Exportar a Word' }));
    await waitFor(() => expect(createObjectURL).toHaveBeenCalled(), { timeout: 10_000 });
  }, 20_000);

  it('shows the student text with an ungrounded block hidden until regenerated, and exports to PowerPoint (TCH-08, TCH-09)', async () => {
    const createObjectURL = vi.fn(() => 'blob:lesson');
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
    signIn('docente@demo.mx');
    renderApp('/docente/lecciones');
    await userEvent.click(await screen.findByRole('button', { name: /Despejar una incógnita/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Generar plan' }));
    await screen.findByRole('heading', { name: 'Despejar una incógnita', level: 1 });

    await userEvent.click(screen.getByRole('button', { name: 'Regenerar Desarrollo' }));
    expect(await screen.findByText('Desarrollo: regenerado.')).toBeInTheDocument();
    expect(screen.getByLabelText('Desarrollo, línea 1')).toHaveValue('Organiza al grupo en equipos de tres y entrega una balanza dibujada a cada uno.');

    await userEvent.click(screen.getByRole('tab', { name: 'Texto para estudiantes' }));
    expect(screen.getByRole('heading', { name: 'La balanza y las ecuaciones' })).toBeInTheDocument();
    expect(screen.getByRole('note', { name: 'Las ecuaciones en la historia sin fuente' })).toBeInTheDocument();
    expect(screen.queryByText(/babilonios/)).not.toBeInTheDocument();
    expect(screen.getByText('Bloques sin fuente que no se exportarán: 1.')).toBeInTheDocument();

    await userEvent.click(within(screen.getByRole('note')).getByRole('button', { name: 'Regenerar' }));
    expect(await screen.findByRole('heading', { name: 'Comprobar el resultado' })).toBeInTheDocument();
    expect(screen.queryByRole('note')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: 'Guion docente' }));
    expect(screen.getByRole('heading', { name: 'Guion' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Exportar a PowerPoint' }));
    await waitFor(() => expect(createObjectURL).toHaveBeenCalled(), { timeout: 15_000 });
  }, 30_000);

  it('requires a unit and a valid length', async () => {
    signIn('docente@demo.mx');
    renderApp('/docente/lecciones');
    await userEvent.click(await screen.findByRole('button', { name: 'Generar plan' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Elige la unidad.');
  });
});
