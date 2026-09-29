import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { api } from '@/mocks/handlers/util';
import { server } from '@/mocks/server';
import { enableFeatures, renderApp, signIn } from '@/test/render';

// These screens are 'soon' for pilot schools; test them as a school that has them on.
beforeEach(() => enableFeatures());

// #40: pages whose data waits on the class list must not hang on a skeleton.
const PAGES = ['/docente/preguntas', '/docente/tendencias', '/docente/monitor', '/docente/limites'];

describe('teacher pages with no classes', () => {
  it.each(PAGES)('%s explains that classes come from the admin', async (path) => {
    server.use(http.get(api('/teacher/classes'), () => HttpResponse.json([])));
    signIn('docente@demo.mx');
    renderApp(path);
    expect(await screen.findByText('Aún no tienes clases asignadas')).toBeInTheDocument();
  });
});

describe('teacher pages when the class list fails', () => {
  it.each(PAGES)('%s shows a retryable error', async (path) => {
    let fail = true;
    server.use(http.get(api('/teacher/classes'), () => (fail ? HttpResponse.json({ error: 'Falla temporal' }, { status: 503 }) : undefined)));
    signIn('docente@demo.mx');
    renderApp(path);
    expect(await screen.findByText(/Falla temporal/)).toBeInTheDocument();
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(screen.queryByText(/Falla temporal/)).not.toBeInTheDocument());
    expect(screen.queryByText('Aún no tienes clases asignadas')).not.toBeInTheDocument();
  });
});
