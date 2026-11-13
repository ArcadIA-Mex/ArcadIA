/**
 * Minimal error reporting. Sends a small JSON beacon to PUBLIC_ERROR_ENDPOINT when
 * configured (any collector: Sentry tunnel, Cloudflare Worker, Render endpoint).
 * Never sends student content: only the error message, stack, path (no query
 * string), role and the API request id for correlating with backend logs.
 */
export interface ErrorContext {
  requestId?: string;
  status?: number;
  source?: 'window' | 'promise' | 'route' | 'api';
  /** API path that failed, without the query string. */
  endpoint?: string;
}

const ENDPOINT = import.meta.env.PUBLIC_ERROR_ENDPOINT?.trim();
const RELEASE = import.meta.env.PUBLIC_RELEASE ?? 'dev';
let role: string | null = null;

export function setMonitoringRole(next: string | null) {
  role = next;
}

export function newRequestId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 10)}`;
}

export function reportError(error: unknown, context: ErrorContext = {}) {
  const err = error instanceof Error ? error : new Error(String(error));
  const payload = {
    message: err.message.slice(0, 500),
    name: err.name,
    stack: err.stack?.split('\n').slice(0, 15).join('\n'),
    path: typeof location !== 'undefined' ? location.pathname : null,
    role,
    release: RELEASE,
    at: new Date().toISOString(),
    ...context,
  };
  if (!ENDPOINT) {
    if (import.meta.env.DEV) console.error('[monitoring]', payload);
    return;
  }
  try {
    const body = JSON.stringify(payload);
    if (!navigator.sendBeacon?.(ENDPOINT, new Blob([body], { type: 'application/json' }))) {
      void fetch(ENDPOINT, { method: 'POST', body, headers: { 'Content-Type': 'application/json' }, keepalive: true });
    }
  } catch {
    // Reporting must never break the app.
  }
}

/** Catch errors that escape React (event handlers, timers, unhandled promises). */
export function installGlobalErrorHandlers() {
  window.addEventListener('error', (e) => reportError(e.error ?? e.message, { source: 'window' }));
  window.addEventListener('unhandledrejection', (e) => reportError(e.reason, { source: 'promise' }));
}
