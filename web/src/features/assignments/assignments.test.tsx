import { teacher } from '@/api';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, signIn } from '@/test/render';

describe('teacher assignments', () => {
  it('lists published assignments with pending counts', async () => {
    signIn('docente@demo.mx');
    renderApp('/docente/tareas');
    const table = await screen.findByRole('table', { name: 'Tareas publicadas' });
    expect(within(table).getByRole('link', { name: 'Ecuaciones lineales: práctica' })).toBeInTheDocument();
  });

  it('generates, edits and publishes an assignment', async () => {
    signIn('docente@demo.mx');
    const { router } = renderApp('/docente/tareas/nueva');
    await userEvent.click(await screen.findByRole('button', { name: /Despejar una incógnita/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByRole('heading', { name: '2. Contenido' })).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('¿Qué tipo de preguntas quieres incluir?'), 'Practicar ecuaciones');
    await userEvent.click(screen.getByRole('button', { name: 'Generar con IA' }));
    expect(await screen.findByRole('heading', { name: 'Vista previa de preguntas (4)' })).toBeInTheDocument();
    // Answer keys are visible so the teacher can catch a wrong AI key before publishing.
    expect(screen.getAllByText(/^Respuesta correcta: /).length).toBeGreaterThan(0);

    await userEvent.click(screen.getByRole('button', { name: 'Quitar pregunta 4' }));
    expect(screen.getByRole('heading', { name: 'Vista previa de preguntas (3)' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByRole('heading', { name: '3. Revisar y publicar' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Publicar tarea' }));
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/docente\/tareas\/a-\d+$/));
    expect(await screen.findByRole('heading', { name: 'Despejar una incógnita: práctica guiada' })).toBeInTheDocument();
  });

  it('keeps the step and blocks a second request while generation is pending', async () => {
    const original = teacher.generateAssignment;
    let finish!: () => void;
    const gate = new Promise<void>(resolve => { finish = resolve; });
    const generate = vi.spyOn(teacher, 'generateAssignment').mockImplementation(async data => {
      await gate;
      return original(data);
    });
    try {
      signIn('docente@demo.mx');
      renderApp('/docente/tareas/nueva');
      await userEvent.click(await screen.findByRole('button', { name: /Despejar una incógnita/ }));
      await userEvent.click(screen.getByRole('button', { name: 'Continuar' }));
      await userEvent.type(await screen.findByLabelText('¿Qué tipo de preguntas quieres incluir?'), 'Practicar ecuaciones');
      const button = screen.getByRole('button', { name: 'Generar con IA' });
      await userEvent.click(button);
      await waitFor(() => expect(generate).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(screen.getByRole('button', { name: /Generando/ })).toBeDisabled());
      finish();
      expect(await screen.findByRole('heading', { name: 'Vista previa de preguntas (4)' })).toBeInTheDocument();
      expect(generate).toHaveBeenCalledTimes(1);
    } finally {
      finish();
      generate.mockRestore();
    }
  });

  it('sends the teacher\'s own rubric with the assignment', async () => {
    const create = vi.spyOn(teacher, 'createAssignment');
    try {
      signIn('docente@demo.mx');
      renderApp('/docente/tareas/nueva');
      await userEvent.click(await screen.findByRole('button', { name: /Despejar una incógnita/ }));
      await userEvent.click(screen.getByRole('button', { name: 'Continuar' }));
      await userEvent.type(await screen.findByLabelText('¿Qué tipo de preguntas quieres incluir?'), 'Practicar ecuaciones');
      await userEvent.click(screen.getByRole('button', { name: 'Generar con IA' }));
      await screen.findByRole('heading', { name: 'Vista previa de preguntas (4)' });
      await userEvent.click(screen.getByRole('button', { name: 'Continuar' }));

      await userEvent.click(await screen.findByRole('button', { name: 'Partir de las preguntas' }));
      const criteria = screen.getByLabelText('Criterios');
      expect((criteria as HTMLTextAreaElement).value).toMatch(/^Pregunta 1: .+\(\d+\)$/m);
      await userEvent.clear(criteria);
      await userEvent.type(criteria, 'Procedimiento (60){enter}Resultado (40)');
      await userEvent.click(screen.getByRole('button', { name: 'Publicar tarea' }));

      await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
      expect(create.mock.calls[0]![0].rubric).toBe('Procedimiento (60)\nResultado (40)');
    } finally {
      create.mockRestore();
    }
  });

  it('asks for a description before generating', async () => {
    signIn('docente@demo.mx');
    renderApp('/docente/tareas/nueva');
    await userEvent.click(await screen.findByRole('button', { name: 'Continuar' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Generar con IA' }));
    expect(screen.getByText('Describe la tarea que quieres crear.')).toBeInTheDocument();
  });
});

describe('grade review (US-03)', () => {
  it('approves a draft with bonus, releases it, and the student sees it', async () => {
    signIn('docente@demo.mx');
    renderApp('/docente/tareas/a-1');
    await userEvent.click(await screen.findByRole('button', { name: 'Revisar Diego Martínez López' }));
    const panel = await screen.findByLabelText('Entrega de Diego Martínez López');
    expect(within(panel).getByText('Borrador de la IA: 76 de 100')).toBeInTheDocument();

    const bonus = within(panel).getByLabelText('Puntos extra (máx. 20)');
    await userEvent.clear(bonus);
    await userEvent.type(bonus, '10');
    expect(within(panel).getByText('Final: 86 de 100')).toBeInTheDocument();
    await userEvent.click(within(panel).getByRole('button', { name: 'Aprobar' }));
    expect(await screen.findByText('Calificación aprobada.')).toBeInTheDocument();

    const approvedPanel = await screen.findByLabelText('Entrega de Diego Martínez López');
    await userEvent.click(await within(approvedPanel).findByRole('button', { name: 'Publicar al estudiante' }));
    expect(await screen.findByText('Calificación publicada.')).toBeInTheDocument();
    expect(await within(await screen.findByLabelText('Entrega de Diego Martínez López')).findByText('Publicación')).toBeInTheDocument();
  });

  it('rejects a bonus above 20% of the max score', async () => {
    signIn('docente@demo.mx');
    renderApp('/docente/tareas/a-1?entrega=sub-1');
    const panel = await screen.findByLabelText('Entrega de Diego Martínez López');
    const bonus = within(panel).getByLabelText('Puntos extra (máx. 20)');
    await userEvent.clear(bonus);
    await userEvent.type(bonus, '25');
    await userEvent.click(within(panel).getByRole('button', { name: 'Aprobar' }));
    expect(within(panel).getByRole('alert')).toHaveTextContent('La calificación debe estar entre 0 y 100.');
  });

  it('AI-grades ungraded work, then approves and releases in bulk', async () => {
    signIn('docente@demo.mx');
    renderApp('/docente/tareas/a-1');
    await userEvent.click(await screen.findByRole('button', { name: 'Calificar con IA' }));
    expect(await screen.findByText('La IA calificó 1 entrega como borrador.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Aprobar borradores' }));
    expect(await screen.findByText('2 calificaciones aprobadas.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Publicar aprobadas' }));
    expect(await screen.findByText('¿Publicar 3 calificaciones?')).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole('button', { name: 'Publicar aprobadas' }).at(-1)!);
    expect(await screen.findByText('3 calificaciones publicadas.')).toBeInTheDocument();
  });
});

describe('rubric (US-02)', () => {
  it('parses typed criteria and requires them to add up to the max score', async () => {
    signIn('docente@demo.mx');
    renderApp('/docente/tareas/a-0');
    await userEvent.click(await screen.findByRole('button', { name: 'Agregar rúbrica' }));
    await userEvent.click(screen.getByRole('tab', { name: 'Escribir criterios' }));
    await userEvent.type(screen.getByLabelText('Criterios'), 'Procedimiento (40){enter}Resultado (40)');
    await userEvent.click(screen.getByRole('button', { name: 'Leer criterios' }));
    expect(await screen.findByDisplayValue('Procedimiento')).toBeInTheDocument();
    expect(screen.getByText('Total: 80 de 100 puntos')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Guardar rúbrica' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Los criterios deben sumar 100 puntos.');

    await userEvent.click(screen.getByRole('button', { name: 'Agregar criterio' }));
    const names = screen.getAllByLabelText('Criterio');
    await userEvent.type(names.at(-1)!, 'Comunicación');
    const points = screen.getAllByLabelText('Puntos');
    await userEvent.clear(points.at(-1)!);
    await userEvent.type(points.at(-1)!, '20');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar rúbrica' }));
    expect(await screen.findByText('Rúbrica guardada.')).toBeInTheDocument();
    expect(await screen.findByText('Comunicación')).toBeInTheDocument();
  });
});
