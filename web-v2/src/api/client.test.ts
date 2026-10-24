import { http, HttpResponse } from 'msw';
import { API_URL } from '@/lib/env';
import { server } from '@/mocks/server';
import { get, setUnauthorizedHandler } from './client';
import { ApiError, NetworkError, messageForError } from './errors';
import { tokenStore } from './tokenStore';

const url = (p: string) => `${API_URL}${p}`;

describe('api client', () => {
  // The other web-v2 suites stub fetch per test, so MSW only runs for this file.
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

  it('only sends headers the backend CORS allows, and still shows a support code on server errors', async () => {
    let sent: string[] = [];
    server.use(
      http.get(url('/api/ping'), ({ request }) => {
        sent = [...request.headers.keys()];
        return HttpResponse.json({ error: 'Falla del servidor' }, { status: 500 });
      }),
    );
    const err = (await get('/api/ping').catch((e: unknown) => e)) as ApiError;
    // A custom header the backend does not allow makes browsers block the whole request.
    expect(sent.filter((h) => !['accept', 'content-type', 'authorization'].includes(h))).toEqual([]);
    expect(err.requestId).toMatch(/^[0-9a-f-]{8,}/);
    expect(messageForError(err, 'x')).toBe(`Falla del servidor (código: ${err.requestId!.slice(0, 8)})`);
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
