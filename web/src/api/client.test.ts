import { http, HttpResponse } from 'msw';
import { API_URL } from '@/lib/env';
import { reportError } from '@/lib/monitoring';
import { server } from '@/mocks/server';
import { get, __resetReportRateLimits, setUnauthorizedHandler } from './client';
import { ApiError, NetworkError, messageForError } from './errors';
import { tokenStore } from './tokenStore';

vi.mock('@/lib/monitoring', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/monitoring')>()),
  reportError: vi.fn(),
}));

const url = (p: string) => `${API_URL}${p}`;

describe('api client', () => {
  // The other suites stub fetch per test, so MSW only runs for this file.
  beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
  afterAll(() => server.close());
  afterEach(() => {
    server.resetHandlers();
    setUnauthorizedHandler(null);
    tokenStore.clear();
    __resetReportRateLimits();
    vi.mocked(reportError).mockClear();
  });

  it('sends the bearer token', async () => {
    let auth: string | null = null;
    server.use(
      http.get(url('/api/ping'), ({ request }) => {
        auth = request.headers.get('Authorization');
        return HttpResponse.json({ ok: true });
      }),
    );
    tokenStore.set('abc');
    await expect(get('/api/ping')).resolves.toEqual({ ok: true });
    expect(auth).toBe('Bearer abc');
  });

  it('only sends headers the backend CORS allows, and the support code matches the sent request id', async () => {
    let sent: string[] = [];
    let sentId: string | null = null;
    server.use(
      http.get(url('/api/ping'), ({ request }) => {
        sent = [...request.headers.keys()];
        sentId = request.headers.get('X-Request-Id');
        return HttpResponse.json({ error: 'Falla del servidor' }, { status: 500 });
      }),
    );
    const err = (await get('/api/ping').catch((e: unknown) => e)) as ApiError;
    // A custom header the backend does not allow makes browsers block the whole request.
    expect(sent.filter((h) => !['accept', 'content-type', 'authorization', 'x-request-id'].includes(h))).toEqual([]);
    expect(sentId).toMatch(/^[0-9a-f-]{8,}/);
    expect(err.requestId).toBe(sentId);
    expect(messageForError(err, 'x')).toBe(`Falla del servidor (código: ${err.requestId!.slice(0, 8)})`);
  });

  it('prefers the request id the server echoes back', async () => {
    server.use(
      http.get(url('/api/ping'), () =>
        HttpResponse.json({ error: 'Falla' }, { status: 500, headers: { 'X-Request-Id': 'server-id-12345' } }),
      ),
    );
    const err = (await get('/api/ping').catch((e: unknown) => e)) as ApiError;
    expect(err.requestId).toBe('server-id-12345');
  });

  it('turns an error response into ApiError with the server message', async () => {
    server.use(http.get(url('/api/ping'), () => HttpResponse.json({ error: 'No encontrado' }, { status: 404 })));
    const err = await get('/api/ping').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(404);
    expect((err as ApiError).message).toBe('No encontrado');
  });

  it('calls the unauthorized handler on 401 when a session exists', async () => {
    server.use(http.get(url('/api/ping'), () => HttpResponse.json({ error: 'No autorizado' }, { status: 401 })));
    const onUnauthorized = vi.fn();
    setUnauthorizedHandler(onUnauthorized);
    tokenStore.set('expired');
    await expect(get('/api/ping')).rejects.toBeInstanceOf(ApiError);
    expect(onUnauthorized).toHaveBeenCalledOnce();
  });

  it('handles empty 204 responses', async () => {
    server.use(http.get(url('/api/ping'), () => new HttpResponse(null, { status: 204 })));
    await expect(get('/api/ping')).resolves.toBeUndefined();
  });

  it('reports network failures as NetworkError', async () => {
    server.use(http.get(url('/api/ping'), () => HttpResponse.error()));
    await expect(get('/api/ping')).rejects.toBeInstanceOf(NetworkError);
  });

  it('reports a timeout as NetworkError("timeout")', async () => {
    server.use(
      http.get(url('/api/slow'), async () => {
        await new Promise((r) => setTimeout(r, 200));
        return HttpResponse.json({});
      }),
    );
    const err = await get('/api/slow', { timeoutMs: 20 }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(NetworkError);
    expect((err as NetworkError).kind).toBe('timeout');
  });

  it('reports each network failure kind once per window, with the request id and no query string', async () => {
    let sentId: string | null = null;
    server.use(
      http.get(url('/api/down'), ({ request }) => {
        sentId ??= request.headers.get('X-Request-Id');
        return HttpResponse.error();
      }),
    );
    const first = (await get('/api/down?q=secret').catch((e: unknown) => e)) as NetworkError;
    await get('/api/down').catch(() => undefined);
    expect(first.requestId).toBe(sentId);
    expect(reportError).toHaveBeenCalledOnce();
    expect(reportError).toHaveBeenCalledWith(first, { requestId: first.requestId, source: 'api', endpoint: '/api/down' });

    server.use(
      http.get(url('/api/slow'), async () => {
        await new Promise((r) => setTimeout(r, 200));
        return HttpResponse.json({});
      }),
    );
    await get('/api/slow', { timeoutMs: 20 }).catch(() => undefined);
    expect(reportError).toHaveBeenCalledTimes(2);
    expect(vi.mocked(reportError).mock.calls[1]?.[0]).toMatchObject({ kind: 'timeout' });
  });

  it('does not report a request the caller cancelled', async () => {
    server.use(
      http.get(url('/api/slow'), async () => {
        await new Promise((r) => setTimeout(r, 200));
        return HttpResponse.json({});
      }),
    );
    const controller = new AbortController();
    const pending = get('/api/slow', { signal: controller.signal }).catch((e: unknown) => e);
    controller.abort();
    expect(await pending).not.toBeInstanceOf(NetworkError);
    expect(reportError).not.toHaveBeenCalled();
  });

  it('reports the same network failure kind again after five minutes', async () => {
    server.use(http.get(url('/api/down'), () => HttpResponse.error()));
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    await get('/api/down').catch(() => undefined);
    now.mockReturnValue(1_000_000 + 5 * 60_000 - 1);
    await get('/api/down').catch(() => undefined);
    expect(reportError).toHaveBeenCalledOnce();
    now.mockReturnValue(1_000_000 + 5 * 60_000);
    await get('/api/down').catch(() => undefined);
    expect(reportError).toHaveBeenCalledTimes(2);
    now.mockRestore();
  });

  it('does not report a 5xx our backend produced, which its logs already hold', async () => {
    server.use(
      http.get(url('/api/crash'), () => HttpResponse.json({ error: 'Error interno del servidor' }, { status: 500, headers: { 'X-Request-Id': 'backend-id-1234' } })),
      http.get(url('/api/rubric'), () => HttpResponse.json({ errorCode: 'rubric_interpretation_failed' }, { status: 502, headers: { 'X-Request-Id': 'backend-id-5678' } })),
    );
    const err = (await get('/api/crash').catch((e: unknown) => e)) as ApiError;
    await get('/api/rubric').catch(() => undefined);
    expect(reportError).not.toHaveBeenCalled();
    // The support code still matches the backend's log line.
    expect(messageForError(err, 'x')).toContain('backend-');
  });

  it('reports a 5xx from in front of the backend once per status per window', async () => {
    server.use(
      http.get(url('/api/a'), () => new HttpResponse('Bad Gateway', { status: 502 })),
      http.get(url('/api/b'), () => new HttpResponse('Service Unavailable', { status: 503 })),
    );
    const now = vi.spyOn(Date, 'now').mockReturnValue(2_000_000);
    const first = (await get('/api/a?secret=1').catch((e: unknown) => e)) as ApiError;
    await get('/api/a').catch(() => undefined);
    await get('/api/b').catch(() => undefined);
    expect(reportError).toHaveBeenCalledTimes(2);
    expect(reportError).toHaveBeenNthCalledWith(1, first, { requestId: first.requestId, status: 502, source: 'api', endpoint: '/api/a' });
    expect(vi.mocked(reportError).mock.calls[1]?.[1]).toMatchObject({ status: 503, endpoint: '/api/b' });
    now.mockReturnValue(2_000_000 + 5 * 60_000);
    await get('/api/a').catch(() => undefined);
    expect(reportError).toHaveBeenCalledTimes(3);
    now.mockRestore();
  });
});
