import userEvent from '@testing-library/user-event';
import { render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { Providers } from './Providers';
import { buildRoutes } from './router';
import { tokenStore } from '@/api';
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


it('keeps the app navigation and session when a child screen crashes', async () => {
  signIn('docente@demo.mx');
  const token = tokenStore.get();
  const routes = buildRoutes();
  const teacher = routes[0]!.children!.find(route => route.path === '/docente')!;
  function CrashingScreen(): never { throw new Error('screen regression test'); }
  teacher.children![0]!.children!.unshift({ path: 'crash-test', element: <CrashingScreen /> });
  const router = createMemoryRouter(routes, { initialEntries: ['/docente/crash-test'] });
  const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  try {
    render(<Providers locale="es"><RouterProvider router={router} /></Providers>);
    expect(await screen.findByRole('heading', { name: 'Algo salió mal' })).toBeInTheDocument();
    expect(screen.getAllByRole('navigation', { name: 'Navegación principal' }).length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'Volver al inicio' })).toHaveAttribute('href', '/docente');
    expect(tokenStore.get()).toBe(token);
  } finally { log.mockRestore(); }
});


it('switches assignment UI between English and Spanish without leaving the screen', async () => {
  signIn('docente@demo.mx');
  const { router } = renderApp('/docente/tareas/nueva');
  await screen.findByRole('heading', { name: 'Nueva tarea' });
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Idioma' }), 'en');
  expect(await screen.findByRole('heading', { name: 'New assignment' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Generate with AI' })).toBeInTheDocument();
  expect(screen.getByLabelText('What assignment would you like to create?')).toBeInTheDocument();
  await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Language' }), 'es');
  expect(await screen.findByRole('button', { name: 'Generar con IA' })).toBeInTheDocument();
  expect(router.state.location.pathname).toBe('/docente/tareas/nueva');
});
