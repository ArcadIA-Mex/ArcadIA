import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, signIn } from '@/test/render';

describe('student work', () => {
  it('lists pending, submitted and graded work', async () => {
    signIn('estudiante@demo.mx');
    renderApp('/estudiante/trabajo');
    const list = await screen.findByRole('list', { name: 'Tareas y quizzes' });
    expect(within(list).getByText('Ecuaciones lineales: práctica')).toBeInTheDocument();
    expect(within(list).getByText('Comprensión lectora: la Independencia de México')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: 'Calificadas' }));
    expect(await screen.findByText('Fracciones en la vida diaria')).toBeInTheDocument();
    expect(screen.getByText('90 / 100')).toBeInTheDocument();
  });

  it('answers and submits an assignment, then waits for review', async () => {
    signIn('estudiante@demo.mx');
    renderApp('/estudiante/trabajo/tarea/a-1');
    await userEvent.click(await screen.findByRole('radio', { name: 'x = 5' }));
    await userEvent.type(screen.getByLabelText('Tu respuesta (2)'), 'Dejar la x sola con operaciones inversas.');
    await userEvent.type(screen.getByLabelText('Tu respuesta (3)'), '7');
    await userEvent.click(screen.getByRole('radio', { name: 'Falso' }));
    await userEvent.click(screen.getByRole('button', { name: 'Entregar tarea' }));
    const buttons = await screen.findAllByRole('button', { name: 'Entregar tarea' });
    await userEvent.click(buttons.at(-1)!);
    expect(await screen.findByText('Tu docente está revisando tu tarea')).toBeInTheDocument();
    // Drafts never reach the student.
    expect(screen.queryByText(/de 100/)).not.toBeInTheDocument();
  });

  it('shows a released grade with bonus and feedback', async () => {
    signIn('estudiante@demo.mx');
    renderApp('/estudiante/trabajo/tarea/a-0');
    expect(await screen.findByText('90 / 100')).toBeInTheDocument();
    expect(screen.getByText('+10 puntos extra de tu docente')).toBeInTheDocument();
    expect(screen.getByText(/Muy buen ejemplo/)).toBeInTheDocument();
  });

  it('requires at least one answer', async () => {
    signIn('estudiante@demo.mx');
    renderApp('/estudiante/trabajo/tarea/a-1');
    await userEvent.click(await screen.findByRole('button', { name: 'Entregar tarea' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Responde al menos una pregunta antes de entregar.');
  });
});
