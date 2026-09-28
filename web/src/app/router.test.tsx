import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { routes } from './router';

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
}

describe('routes', () => {
  it.each([
    ['/', 'ArcadIA'],
    ['/ingresar', 'Iniciar sesión'],
    ['/registro', 'Crear cuenta'],
    ['/estudiante', 'Inicio · Estudiante'],
    ['/docente', 'Inicio · Docente'],
    ['/admin', 'Inicio · Administración'],
  ])('renders %s', (path, heading) => {
    renderAt(path);
    expect(screen.getByRole('heading', { level: 1, name: heading })).toBeInTheDocument();
  });

  it('shows 404 for unknown routes', () => {
    renderAt('/no-existe');
    expect(screen.getByRole('heading', { name: 'Página no encontrada' })).toBeInTheDocument();
  });
});
