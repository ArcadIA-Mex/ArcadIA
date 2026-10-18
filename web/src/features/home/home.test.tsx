import { screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { API_URL } from '@/lib/env';
import { server } from '@/mocks/server';
import { renderApp, signIn } from '@/test/render';

describe('student home', () => {
  it('shows usage, pending work and progress', async () => {
    signIn('estudiante@demo.mx');
    renderApp('/estudiante');
    expect(await screen.findByText('12 de 30 preguntas a los agentes')).toBeInTheDocument();
    expect(await screen.findByText('Quiz 3: Ecuaciones lineales')).toBeInTheDocument();
    expect(screen.getByText('Comprensión lectora: la Independencia de México')).toBeInTheDocument();
    // Submitted quizzes are not pending.
    expect(screen.queryByText('Quiz 2: Fracciones y decimales')).not.toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Racha de estudio' })).toBeInTheDocument();
    expect(await screen.findByText(/^\d+ días$/)).toBeInTheDocument();
  });

  it('shows a retryable error when a request fails', async () => {
    server.use(http.get(`${API_URL}/api/student/work`, () => HttpResponse.json({ error: 'boom' }, { status: 500 })));
    signIn('estudiante@demo.mx');
    renderApp('/estudiante');
    const alerts = await screen.findAllByRole('alert');
    expect(alerts[0]).toHaveTextContent('No pudimos cargar esta información.');
  });
});

describe('teacher home', () => {
  it('shows stats and students for the selected class', async () => {
    signIn('docente@demo.mx');
    renderApp('/docente');
    expect(await screen.findByText('Valeria Ortiz Ramírez')).toBeInTheDocument();
    expect(screen.getByText('64')).toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText('Clase'), 'c-2');
    expect(await screen.findByText('Regina Vázquez Soto')).toBeInTheDocument();
    expect(screen.getByText('22')).toBeInTheDocument();
  });

  it('explains when no classes are assigned', async () => {
    server.use(http.get(`${API_URL}/api/teacher/classes`, () => HttpResponse.json([])));
    signIn('docente@demo.mx');
    renderApp('/docente');
    expect(await screen.findByText('Aún no tienes clases asignadas')).toBeInTheDocument();
  });
});

describe('admin home', () => {
  it('shows school totals, agent usage and top groups', async () => {
    signIn('admin@demo.mx');
    renderApp('/admin');
    expect(await screen.findByText('9,874')).toBeInTheDocument();
    expect(screen.getByText('Explica')).toBeInTheDocument();
    const groups = screen.getByRole('list', { name: 'Grupos con más preguntas' });
    expect(within(groups).getByText('2° de secundaria · B')).toBeInTheDocument();
  });
});

describe('home navigation', () => {
  it('opens pending student work directly from its title', async () => {
    signIn('estudiante@demo.mx');
    const { router } = renderApp('/estudiante');
    const assignment = await screen.findByRole('link', { name: /^Comprensión lectora: la Independencia de México/ });
    expect(assignment.getAttribute('href')).toMatch(/^\/estudiante\/trabajo\/tarea\//);
    await userEvent.click(assignment);
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/estudiante\/trabajo\/tarea\//));
  });

  it('opens assignment creation from the teacher dashboard', async () => {
    signIn('docente@demo.mx');
    const { router } = renderApp('/docente');
    await userEvent.click(await screen.findByRole('link', { name: 'Nueva tarea' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/docente/tareas/nueva'));
  });
});
