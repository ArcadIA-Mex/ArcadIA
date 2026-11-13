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

// When each kind of failure was last reported (a network failure kind, or a 5xx status). An
// outage fails every request on screen at once; one report per kind per window says enough,
// and a later outage in a long-open tab is still reported.
const REPORT_WINDOW_MS = 5 * 60_000;
const lastReport = new Map<string, number>();

function shouldReport(kind: string): boolean {
  const now = Date.now();
  const last = lastReport.get(kind);
  if (last !== undefined && now - last < REPORT_WINDOW_MS) return false;
  lastReport.set(kind, now);
  return true;
}

/** Test hook: forget which failures were reported. */
export function __resetReportRateLimits(): void {
  lastReport.clear();
}

async function request<T = unknown>(path: string, options: RequestOptions = {}): Promise<T> {
  const token = tokenStore.get();
  const { timeoutMs, signal: callerSignal, headers: extraHeaders, ...init } = options;
  // Sent so the backend logs this request under the same id; its first 8 characters are
  // the support code shown on server errors. The backend's CORS allows and exposes it.
  const requestId = newRequestId();
  // For reports: the path without its query string, so search text and filters stay out.
  const endpoint = path.split('?')[0];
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
    if (shouldReport(failure.kind)) reportError(failure, { requestId, source: 'api', endpoint });
    throw failure;
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener('abort', onCallerAbort);
  }

  if (!res.ok) {
    const body = (await res.json().catch(() => ({ error: 'Error de red' }))) as { error?: string };
    if (res.status === 401 && token) onUnauthorized?.();
    const error = new ApiError(body.error ?? 'Error desconocido', res.status, body);
    const echoedId = res.headers.get('X-Request-Id');
    error.requestId = echoedId ?? requestId;
    // A response our backend produced echoes X-Request-Id and is already in its logs
    // (http.request, and http.unhandled for a crash) under the same id. Only report 5xx
    // responses from something in between, such as Render's proxy during a deploy or crash.
    if (res.status >= 500 && !echoedId && shouldReport(`status:${res.status}`)) {
      reportError(error, { requestId: error.requestId, status: res.status, source: 'api', endpoint });
    }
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
