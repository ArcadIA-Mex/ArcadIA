import { API_URL } from '@/lib/env';
import { newRequestId, reportError } from '@/lib/monitoring';
import { ApiError, classifyFetchError, isAbortError } from './errors';
import { tokenStore } from './tokenStore';

/**
 * Client-side request budget.
 *
 * Deliberately below the server's 120s idleTimeout so a slow request surfaces
 * as a clean typed timeout rather than a socket the server closed underneath
 * us. Generation legitimately takes tens of seconds, so this cannot be much tighter.
 */
const DEFAULT_TIMEOUT_MS = 90_000;

export interface RequestOptions extends RequestInit {
  timeoutMs?: number;
}

type UnauthorizedHandler = () => void;
let onUnauthorized: UnauthorizedHandler | null = null;

/** Registered by the auth provider: a 401 on an authenticated request ends the session. */
export function setUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  onUnauthorized = handler;
}

// When each network failure kind was last reported. A dropped connection fails every request
// on screen at once; one report per kind per window says enough, and a later outage in a
// long-open tab is still reported.
const NETWORK_REPORT_WINDOW_MS = 5 * 60_000;
const lastNetworkReport = new Map<string, number>();

/** Test hook: forget which network failures were reported. */
export function resetReportedNetworkFailures(): void {
  lastNetworkReport.clear();
}

async function request<T = unknown>(path: string, options: RequestOptions = {}): Promise<T> {
  const token = tokenStore.get();
  const { timeoutMs, signal: callerSignal, headers: extraHeaders, ...init } = options;
  // Sent so the backend logs this request under the same id; its first 8 characters are
  // the support code shown on server errors. The backend's CORS allows and exposes it.
  const requestId = newRequestId();
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Request-Id': requestId,
    ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...(extraHeaders as Record<string, string> | undefined),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs ?? DEFAULT_TIMEOUT_MS);

  // Let a caller cancel too (navigating away, superseding an earlier request).
  const onCallerAbort = () => controller.abort();
  if (callerSignal?.aborted) controller.abort();
  callerSignal?.addEventListener('abort', onCallerAbort);

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { ...init, headers, signal: controller.signal });
  } catch (err) {
    // A caller-driven abort is not a failure — let it propagate untouched.
    if (isAbortError(err) && !timedOut) throw err;
    const failure = classifyFetchError(err, timedOut);
    failure.requestId = requestId;
    const now = Date.now();
    const last = lastNetworkReport.get(failure.kind);
    if (last === undefined || now - last >= NETWORK_REPORT_WINDOW_MS) {
      lastNetworkReport.set(failure.kind, now);
      // endpoint without the query string: search text and filters stay out of reports.
      reportError(failure, { requestId, source: 'api', endpoint: path.split('?')[0] });
    }
    throw failure;
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener('abort', onCallerAbort);
  }

  if (!res.ok) {
    const body = (await res.json().catch(() => ({ error: 'Error de red' }))) as { error?: string };
    if (res.status === 401 && token) onUnauthorized?.();
    const error = new ApiError(body.error ?? 'Error desconocido', res.status, body);
    error.requestId = res.headers.get('X-Request-Id') ?? requestId;
    if (res.status >= 500) reportError(error, { requestId: error.requestId, status: res.status, source: 'api', endpoint: path.split('?')[0] });
    throw error;
  }

  if (res.status === 204) return undefined as T;
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

type Opts = Omit<RequestOptions, 'method' | 'body'>;

export function get<T = unknown>(path: string, opts?: Opts): Promise<T> {
  return request<T>(path, { ...opts, method: 'GET' });
}

export function post<T = unknown>(path: string, data?: unknown, opts?: Opts): Promise<T> {
  return request<T>(path, { ...opts, method: 'POST', body: JSON.stringify(data ?? {}) });
}

export function put<T = unknown>(path: string, data?: unknown, opts?: Opts): Promise<T> {
  return request<T>(path, { ...opts, method: 'PUT', body: JSON.stringify(data ?? {}) });
}

export function patch<T = unknown>(path: string, data?: unknown, opts?: Opts): Promise<T> {
  return request<T>(path, { ...opts, method: 'PATCH', body: JSON.stringify(data ?? {}) });
}

export function del<T = unknown>(path: string, opts?: Opts): Promise<T> {
  return request<T>(path, { ...opts, method: 'DELETE' });
}
