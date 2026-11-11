import { http, HttpResponse } from 'msw';
import { API_URL } from '@/lib/env';
import { server } from '@/mocks/server';
import { get, setUnauthorizedHandler } from './client';
import { ApiError, NetworkError, messageForError } from './errors';
import { tokenStore } from './tokenStore';

const url = (p: string) => `${API_URL}${p}`;

describe('api client', () => {
  // The other suites stub fetch per test, so MSW only runs for this file.
  beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
  afterAll(() => server.close());
  afterEach(() => {
    server.resetHandlers();
    setUnauthorizedHandler(null);
    tokenStore.clear();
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
});
