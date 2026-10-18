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

export async function request<T = unknown>(path: string, options: RequestOptions = {}): Promise<T> {
  const token = tokenStore.get();
  const { timeoutMs, signal: callerSignal, headers: extraHeaders, ...init } = options;
  // Kept on our side for error codes and reports. Not sent as an X-Request-Id header yet:
  // the backend's CORS only allows Content-Type and Authorization, so browsers would block
  // every call. Send it again once the backend allows and exposes that header.
  const requestId = newRequestId();
  const headers: Record<string, string> = {
    Accept: 'application/json',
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
    throw classifyFetchError(err, timedOut);
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener('abort', onCallerAbort);
  }

  if (!res.ok) {
    const body = (await res.json().catch(() => ({ error: 'Error de red' }))) as { error?: string };
    if (res.status === 401 && token) onUnauthorized?.();
    const error = new ApiError(body.error ?? 'Error desconocido', res.status, body);
    error.requestId = res.headers.get('X-Request-Id') ?? requestId;
    if (res.status >= 500) reportError(error, { requestId: error.requestId, status: res.status, source: 'api' });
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
