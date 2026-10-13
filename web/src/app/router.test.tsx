import { screen } from '@testing-library/react';
import { renderApp, signIn } from '@/test/render';

describe('routing', () => {
  it('renders the public home, login and registration', async () => {
    renderApp('/');
    expect(await screen.findByRole('heading', { level: 1, name: /Más simple para enseñar/ })).toBeInTheDocument();
  });

  it.each([
    ['/ingresar', 'Iniciar sesión'],
    ['/registro', /Ingresa el código/],
  ])('renders %s', async (path, text) => {
    renderApp(path);
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it('shows 404 for unknown routes', async () => {
    renderApp('/no-existe');
    expect(await screen.findByRole('heading', { name: 'Página no encontrada' })).toBeInTheDocument();
  });

  it('sends logged-out users to login, keeping where they were going', async () => {
    const { router } = renderApp('/docente/cuenta');
    expect(await screen.findByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/ingresar');
    expect(router.state.location.search).toBe('?next=%2Fdocente%2Fcuenta');
  });

  it('sends a user to their own role area', async () => {
    signIn('estudiante@demo.mx');
    const { router } = renderApp('/admin');
    expect(await screen.findByRole('heading', { name: 'Hola, Valeria' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/estudiante');
  });

  it('loads a deep link directly after a hard refresh (no bounce to login)', async () => {
    signIn('docente@demo.mx');
    const { router } = renderApp('/docente/cuenta');
    expect(await screen.findByRole('heading', { name: 'Mi cuenta' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/docente/cuenta');
  });

  it('redirects a logged-in user away from login', async () => {
    signIn('admin@demo.mx');
    const { router } = renderApp('/ingresar');
    await screen.findByText('Estudiantes');
    expect(router.state.location.pathname).toBe('/admin');
  });
});
