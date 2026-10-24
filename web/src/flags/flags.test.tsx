import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import type { SchoolFeatures } from '@/api/proposed';
import { DEFAULT_FEATURES } from '@/api/proposed';
import { api } from '@/mocks/handlers/util';
import { server } from '@/mocks/server';
import { renderApp, signIn } from '@/test/render';

function useFlags(overrides: Partial<SchoolFeatures>) {
  server.use(http.get(api('/school/features'), () => HttpResponse.json({ ...DEFAULT_FEATURES, ...overrides })));
}

/** Every request path the app makes during a test. */
function recordRequests() {
  const paths: string[] = [];
  const listener = ({ request }: { request: Request }) => {
    paths.push(new URL(request.url).pathname);
  };
  server.events.on('request:start', listener);
  return { paths, stop: () => server.events.removeListener('request:start', listener) };
}

const topNav = () => screen.getAllByRole('navigation', { name: 'Navegación principal' })[0]!;
const bottomBar = () => screen.getAllByRole('navigation', { name: 'Navegación principal' })[1]!;

describe('feature flags: soon', () => {
  it('shows the nav item as Próximamente and the page never loads its data', async () => {
    const requests = recordRequests();
    signIn('docente@demo.mx');
    renderApp('/docente/tendencias');
    expect(await screen.findByRole('heading', { level: 1, name: 'Tendencias' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Me interesa' })).toBeInTheDocument();
    await userEvent.click(within(topNav()).getByRole('button', { name: 'Más' }));
    expect(within(topNav()).getByRole('link', { name: 'Tendencias Próximamente' })).toHaveAttribute('href', '/docente/tendencias');
    // Give any stray query time to fire before checking.
    await new Promise((r) => setTimeout(r, 50));
    requests.stop();
    expect(requests.paths.filter((p) => p.includes('/teacher/trends') || p.includes('/teacher/pedagogy') || p.includes('/teacher/classes'))).toEqual([]);
  });

  it('keeps soon items out of the mobile bottom bar and puts them under Más', async () => {
    signIn('docente@demo.mx');
    renderApp('/docente');
    await screen.findByRole('heading', { name: /Hola, Guadalupe/ });
    const bar = bottomBar();
    expect(within(bar).queryByRole('link', { name: /Próximamente/ })).not.toBeInTheDocument();
    await userEvent.click(within(bar).getByRole('button', { name: 'Más' }));
    const more = await screen.findByRole('navigation', { name: 'Más' });
    for (const name of ['Materiales', 'Planes de clase', 'Lo que preguntan', 'Tendencias']) {
      expect(within(more).getByRole('link', { name: `${name} Próximamente` })).toBeInTheDocument();
    }
  });

  it('sends "Me interesa" once per user', async () => {
    let posts = 0;
    server.use(
      http.post(api('/feature-interest'), () => {
        posts++;
        return HttpResponse.json({ ok: true });
      }),
    );
    signIn('admin@demo.mx');
    const first = renderApp('/admin/aprendizaje');
    await userEvent.click(await screen.findByRole('button', { name: 'Me interesa' }));
    expect(await screen.findByText('Registramos tu interés.')).toBeInTheDocument();
    expect(screen.getByText('Gracias, te avisaremos cuando esté lista.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Me interesa' })).not.toBeInTheDocument();
    first.unmount();

    renderApp('/admin/aprendizaje');
    expect(await screen.findByText('Gracias, te avisaremos cuando esté lista.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Me interesa' })).not.toBeInTheDocument();
    expect(posts).toBe(1);
  });

  it('shows Evalúa as a Próximamente agent card', async () => {
    signIn('estudiante@demo.mx');
    renderApp('/estudiante/agentes');
    await userEvent.click(await screen.findByRole('link', { name: 'Evalúa, Próximamente' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Evalúa' })).toBeInTheDocument();
  });
});

describe('feature flags: off', () => {
  it('hides the nav item and the route is a 404', async () => {
    useFlags({ trends: 'off', agent_evalua: 'off' });
    signIn('docente@demo.mx');
    renderApp('/docente/tendencias');
    expect(await screen.findByRole('heading', { name: 'Página no encontrada' })).toBeInTheDocument();
    await userEvent.click(within(topNav()).getByRole('button', { name: 'Más' }));
    expect(within(topNav()).queryByRole('link', { name: /Tendencias/ })).not.toBeInTheDocument();
    expect(within(topNav()).getByRole('link', { name: 'Monitor' })).toBeInTheDocument();
  });

  it('hides the Evalúa card', async () => {
    useFlags({ agent_evalua: 'off' });
    signIn('estudiante@demo.mx');
    renderApp('/estudiante/agentes');
    expect(await screen.findByRole('link', { name: 'Abrir Explica' })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('link', { name: /Evalúa/ })).not.toBeInTheDocument());
  });
});

describe('feature flags: on', () => {
  it('renders the real page and a normal nav item', async () => {
    useFlags({ trends: 'on' });
    signIn('docente@demo.mx');
    renderApp('/docente/tendencias');
    expect(await screen.findByRole('group', { name: 'Preguntas por día en el periodo' })).toBeInTheDocument();
    await userEvent.click(within(topNav()).getByRole('button', { name: 'Más' }));
    expect(within(topNav()).getByRole('link', { name: 'Tendencias' })).toBeInTheDocument();
  });

  it('falls back to the pilot defaults when the flags call fails', async () => {
    server.use(http.get(api('/school/features'), () => HttpResponse.json({ error: 'caído' }, { status: 503 })));
    signIn('docente@demo.mx');
    renderApp('/docente/materiales');
    expect(await screen.findByRole('button', { name: 'Me interesa' }, { timeout: 4000 })).toBeInTheDocument();
  });
});
