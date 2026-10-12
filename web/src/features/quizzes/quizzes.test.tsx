import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { db } from '@/mocks/db';
import { renderApp, signIn } from '@/test/render';

const nowS = () => Math.floor(Date.now() / 1000);

describe('quiz generator (US-05)', () => {
  it('generates the exact mix, regenerates a question, and publishes', async () => {
    signIn('docente@demo.mx');
    const { router } = renderApp('/docente/quizzes/nuevo');
    const count = await screen.findByLabelText('Número de preguntas');
    await userEvent.clear(count);
    await userEvent.type(count, '5');
    const mix = screen.getByLabelText('Preguntas abiertas: 30%');
    fireEvent.change(mix, { target: { value: '50' } });
    expect(screen.getByText('3 abiertas y 2 de opción múltiple')).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Tiempo límite'), '15');
    await userEvent.click(screen.getByRole('button', { name: 'Generar quiz' }));

    const items = await screen.findAllByRole('listitem', { name: /^Pregunta \d$/ });
    expect(items).toHaveLength(5);
    expect(items.filter((li) => within(li).queryByText('Abierta'))).toHaveLength(3);

    const first = within(items[0]!).getByLabelText('Texto de la pregunta') as HTMLTextAreaElement;
    const before = first.value;
    await userEvent.click(screen.getByRole('button', { name: 'Regenerar pregunta 1' }));
    await waitFor(() => expect((within(items[0]!).getByLabelText('Texto de la pregunta') as HTMLTextAreaElement).value).not.toBe(before));

    await userEvent.click(screen.getByRole('button', { name: 'Publicar quiz' }));
    expect(await screen.findByText('Quiz publicado.')).toBeInTheDocument();
    await waitFor(() => expect(router.state.location.pathname).toBe('/docente/quizzes'));
    expect(db.quizzes.at(-1)?.time_limit_minutes).toBe(15);
  });
});

describe('timed quiz', () => {
  it('starts, answers and submits; open answers wait for review', async () => {
    signIn('estudiante@demo.mx');
    renderApp('/estudiante/trabajo/quiz/q-1');
    expect(await screen.findByText(/Tienes 15 minutos/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Comenzar quiz' }));
    expect(await screen.findByRole('timer', { name: 'Tiempo restante' })).toHaveTextContent(/1[45]:\d\d/);

    await userEvent.click(screen.getByRole('radio', { name: 'x = 5' }));
    await userEvent.click(screen.getByRole('radio', { name: 'La división' }));
    await userEvent.type(screen.getByLabelText('Tu respuesta (3)'), 'Resto 3 y divido entre 2.');
    await userEvent.click(screen.getByRole('button', { name: 'Entregar quiz' }));
    await userEvent.click(screen.getAllByRole('button', { name: 'Entregar quiz' }).at(-1)!);
    expect(await screen.findByText('2 de 2 aciertos')).toBeInTheDocument();
    expect(screen.getAllByText('Tus respuestas abiertas las revisará tu docente.').length).toBeGreaterThan(0);
  });

  it('auto-submits when the server deadline passes', async () => {
    const started = nowS();
    db.attempts.push({ id: 'att-x', quiz_id: 'q-1', student_id: 'u-stu-1', started_at: started, deadline_at: started + 2, answers: null, score: null, total: null, submitted_at: null });
    signIn('estudiante@demo.mx');
    renderApp('/estudiante/trabajo/quiz/q-1');
    expect(await screen.findByRole('timer')).toBeInTheDocument();
    expect(await screen.findByText('0 de 2 aciertos', {}, { timeout: 6000 })).toBeInTheDocument();
  }, 10_000);

  it('rejects a submission long after the deadline', async () => {
    const started = nowS() - 3600;
    db.attempts.push({ id: 'att-y', quiz_id: 'q-1', student_id: 'u-stu-1', started_at: started, deadline_at: nowS() + 600, answers: null, score: null, total: null, submitted_at: null });
    signIn('estudiante@demo.mx');
    renderApp('/estudiante/trabajo/quiz/q-1');
    await screen.findByRole('timer');
    db.attempts.find((a) => a.id === 'att-y')!.deadline_at = nowS() - 120;
    await userEvent.click(screen.getByRole('button', { name: 'Entregar quiz' }));
    await userEvent.click(screen.getAllByRole('button', { name: 'Entregar quiz' }).at(-1)!);
    expect(await screen.findByText('El tiempo del quiz terminó antes de que se enviaran tus respuestas.')).toBeInTheDocument();
  });
});

describe('quiz review (US-05)', () => {
  it('lists quizzes with attempts waiting for review', async () => {
    signIn('docente@demo.mx');
    renderApp('/docente/quizzes');
    const table = await screen.findByRole('table', { name: 'Quizzes publicados' });
    const row = within(table).getByRole('link', { name: 'Quiz 3' }).closest('tr')!;
    // Quiz, Grupo, Respuestas, Por revisar
    expect(within(row).getAllByRole('cell')[3]).toHaveTextContent('2');
  });

  it('grades an open answer from the AI draft, approves and releases it', async () => {
    signIn('docente@demo.mx');
    renderApp('/docente/quizzes/q-1');
    expect(await screen.findByText('2 de 4 entregaron · 0 publicadas', { exact: false })).toBeInTheDocument();
    expect(screen.getByText('Se acabó el tiempo')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Revisar Ximena Cruz Flores' }));
    const panel = await screen.findByLabelText('Entrega de Ximena Cruz Flores');
    expect(within(panel).getByText('Borrador de la IA: 0.5 de 1')).toBeInTheDocument();
    await userEvent.selectOptions(within(panel).getByLabelText('Puntos (3)'), '1');
    const note = within(panel).getByLabelText('Comentario para el estudiante (3)');
    await userEvent.clear(note);
    await userEvent.type(note, 'Bien, pero escribe el valor de x.');
    expect(within(panel).getByText('Calificación: 2 de 3')).toBeInTheDocument();
    await userEvent.click(within(panel).getByRole('button', { name: 'Aprobar' }));
    expect(await screen.findByText('Calificación aprobada.')).toBeInTheDocument();

    await userEvent.click(await within(screen.getByLabelText('Entrega de Ximena Cruz Flores')).findByRole('button', { name: 'Publicar al estudiante' }));
    expect(await screen.findByText('Calificación publicada.')).toBeInTheDocument();
    const att = db.attempts.find((a) => a.id === 'att-3')!;
    expect(att.status).toBe('released');
    expect(att.open?.[0]).toMatchObject({ score: 1, feedback: 'Bien, pero escribe el valor de x.' });
  });

  it('approves every draft with the AI grades and releases them together', async () => {
    signIn('docente@demo.mx');
    renderApp('/docente/quizzes/q-1');
    await userEvent.click(await screen.findByRole('button', { name: 'Aprobar borradores' }));
    expect(await screen.findByText('2 calificaciones aprobadas.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Publicar aprobadas' }));
    await userEvent.click(screen.getAllByRole('button', { name: 'Publicar aprobadas' }).at(-1)!);
    expect(await screen.findByText('2 calificaciones publicadas.')).toBeInTheDocument();
    expect(db.attempts.filter((a) => a.quiz_id === 'q-1').every((a) => a.status === 'released')).toBe(true);
  });

  it('lets a student take the quiz again', async () => {
    signIn('docente@demo.mx');
    renderApp('/docente/quizzes/q-1?intento=att-2');
    const panel = await screen.findByLabelText('Entrega de Diego Martínez López');
    await userEvent.click(within(panel).getByRole('button', { name: 'Permitir otro intento' }));
    await userEvent.click(screen.getAllByRole('button', { name: 'Permitir otro intento' }).at(-1)!);
    expect(await screen.findByText('La entrega se borró. Diego Martínez López puede volver a hacer el quiz.')).toBeInTheDocument();
    expect(db.attempts.some((a) => a.id === 'att-2')).toBe(false);
  });

  it('shows the student their released grade and the teacher note', async () => {
    db.attempts.push({
      id: 'att-z', quiz_id: 'q-1', student_id: 'u-stu-1', started_at: nowS() - 900, deadline_at: null, answers: ['x = 5', 'La suma', 'Resto 3 y divido entre 2.'],
      score: 1, total: 2, submitted_at: nowS() - 600, status: 'released', released_at: nowS() - 60,
      open: [{ question_index: 2, ai_score: 0.5, ai_feedback: null, score: 0.5, feedback: 'Te faltó el resultado.' }],
    });
    signIn('estudiante@demo.mx');
    renderApp('/estudiante/trabajo/quiz/q-1');
    expect(await screen.findByText('Calificación: 1.5 de 3')).toBeInTheDocument();
    expect(screen.getByText('0.5 de 1 punto')).toBeInTheDocument();
    expect(screen.getByText(/Te faltó el resultado\./)).toBeInTheDocument();
    expect(screen.queryByText('Tus respuestas abiertas las revisará tu docente.')).not.toBeInTheDocument();
  });
});

describe('key concepts', () => {
  it('adds, removes and saves concepts', async () => {
    signIn('docente@demo.mx');
    renderApp('/docente/conceptos');
    expect(await screen.findByText('Incógnita')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Quitar Igualdad' }));
    await userEvent.type(screen.getByLabelText('Agregar concepto'), 'Balanza');
    await userEvent.click(screen.getByRole('button', { name: 'Agregar concepto' }));
    await userEvent.click(screen.getByRole('button', { name: 'Guardar conceptos' }));
    expect(await screen.findByText('Conceptos guardados.')).toBeInTheDocument();
    expect(db.concepts[0]?.concepts).toEqual(['Ecuación', 'Incógnita', 'Operación inversa', 'Balanza']);
  });
});

describe('student profile', () => {
  it('shows the weekly schedule and recent questions', async () => {
    signIn('estudiante@demo.mx');
    renderApp('/estudiante/perfil');
    const schedule = await screen.findByRole('table', { name: 'Horario semanal de clases' });
    expect(within(schedule).getByText('08:00–08:50')).toBeInTheDocument();
    expect(await screen.findByRole('list', { name: 'Mis preguntas recientes' })).toBeInTheDocument();
  });
});
