import { StrictMode } from 'react';
import { render, screen } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { reportError } from '@/lib/monitoring';
import { I18nProvider } from '@/i18n';
import { RouteError } from './App';

vi.mock('@/lib/monitoring', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/monitoring')>()),
  reportError: vi.fn(),
}));

function renderRoute(element: React.ReactNode, loader?: () => unknown) {
  const router = createMemoryRouter([{ path: '/', element, loader, errorElement: <RouteError /> }]);
  return render(<StrictMode><I18nProvider><RouterProvider router={router} /></I18nProvider></StrictMode>);
}

describe('RouteError', () => {
  beforeEach(() => {
    vi.mocked(reportError).mockClear();
    // React logs caught render errors; keep the test output readable.
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it('reports a crashed screen once, with source "route"', async () => {
    const boom = new Error('render failed');
    function Crash(): never { throw boom; }
    renderRoute(<Crash />);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(reportError).toHaveBeenCalledOnce();
    expect(reportError).toHaveBeenCalledWith(boom, { source: 'route' });
  });

  it('does not report a thrown 4xx response', async () => {
    renderRoute(<p>ok</p>, () => { throw new Response('missing', { status: 404 }); });
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(reportError).not.toHaveBeenCalled();
  });

  it('reports a 5xx response with its status instead of "[object Object]"', async () => {
    renderRoute(<p>ok</p>, () => { throw new Response('down', { status: 503, statusText: 'Service Unavailable' }); });
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(reportError).toHaveBeenCalledOnce();
    const [failure, context] = vi.mocked(reportError).mock.calls[0] ?? [];
    expect(failure).toBeInstanceOf(Error);
    expect(failure).toMatchObject({ name: 'RouteErrorResponse', message: 'Route responded 503 Service Unavailable' });
    expect(context).toEqual({ source: 'route', status: 503 });
  });

  it('reports a thrown string once under StrictMode', async () => {
    function Crash(): never { throw 'boom'; }
    renderRoute(<Crash />);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(reportError).toHaveBeenCalledOnce();
    expect(reportError).toHaveBeenCalledWith('boom', { source: 'route' });
  });

  it('reports a 5xx response once even when the error page mounts again', async () => {
    const router = createMemoryRouter([{ path: '/', element: <p>ok</p>, loader: () => { throw new Response('down', { status: 503 }); }, errorElement: <RouteError /> }]);
    const view = () => render(<I18nProvider><RouterProvider router={router} /></I18nProvider>);
    const first = view();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    first.unmount();
    view();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(reportError).toHaveBeenCalledOnce();
  });
});
