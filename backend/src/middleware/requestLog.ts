import type { MiddlewareHandler } from 'hono'
import type { AppEnv } from './auth'
import { log, withRequestId } from '../utils/logger'

/** Accept the browser's id only if it looks like one; anything else is replaced. */
const VALID_REQUEST_ID = /^[A-Za-z0-9-]{8,64}$/

/** Scanners send very long paths; the first 200 characters identify the route. */
const MAX_LOGGED_PATH = 200

export function logPath(path: string): string {
  return path.length > MAX_LOGGED_PATH ? `${path.slice(0, MAX_LOGGED_PATH)}…` : path
}

/** Liveness probes run every few seconds; a healthy one is only worth a debug line. */
const PROBE_PATHS = new Set(['/health', '/ready'])

/**
 * Give every request an id and write one `http.request` line when it finishes.
 *
 * The id comes from the web client's `X-Request-Id` (the first 8 characters are
 * the "código" shown to users on server errors) and is echoed back on the
 * response, so a support report can be matched to this line.
 */
export const requestLog: MiddlewareHandler<AppEnv> = async (c, next) => {
  const incoming = c.req.header('X-Request-Id')
  const requestId = incoming && VALID_REQUEST_ID.test(incoming) ? incoming : crypto.randomUUID()
  c.set('requestId', requestId)
  const started = performance.now()

  await withRequestId(requestId, next)

  try {
    c.res.headers.set('X-Request-Id', requestId)
  } catch {
    // Some responses carry immutable headers; copy once to attach the id.
    c.res = new Response(c.res.body, c.res)
    c.res.headers.set('X-Request-Id', requestId)
  }

  const status = c.res.status
  const method = c.req.method
  const path = c.req.path
  const quiet = method === 'OPTIONS' || (PROBE_PATHS.has(path) && status < 400)
  const level = quiet ? 'debug' : status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info'
  const user = c.get('user')
  // Written in the request's context, so it carries the same requestId as its other lines.
  withRequestId(requestId, () => log[level]('http.request', {
    method,
    path: logPath(path),
    status,
    ms: Math.round(performance.now() - started),
    userId: user?.sub,
    role: user?.role,
    schoolId: user?.schoolId,
  }))
}
