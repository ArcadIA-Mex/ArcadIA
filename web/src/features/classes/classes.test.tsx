import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderApp, signIn } from '@/test/render';

describe('teacher classes', () => {
  it('opens a class, its live session, and a student', async () => {
    signIn('docente@demo.mx');
    const { router } = renderApp('/docente/clases');
    await userEvent.click(await screen.findByRole('link', { name: /2° de secundaria · B/ }));
    expect(await screen.findByRole('heading', { name: '2° de secundaria · B' })).toBeInTheDocument();
    expect(await screen.findByRole('list', { name: 'Preguntas recientes' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('link', { name: 'Sesión en vivo' }));
    expect(await screen.findByRole('heading', { name: 'Sesión en vivo · 2° de secundaria B' })).toBeInTheDocument();
    expect((await screen.findAllByText('¿Por qué se resta en los dos lados de la ecuación?')).length).toBeGreaterThan(0);

    router.navigate('/docente/alumnos/s-2');
    expect(await screen.findByRole('heading', { name: 'Diego Martínez López' })).toBeInTheDocument();
    expect(await screen.findByRole('list', { name: 'Preguntas del estudiante' })).toBeInTheDocument();
  });
});
