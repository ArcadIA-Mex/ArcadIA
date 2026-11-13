/**
 * Structured production logging: one JSON object per line on stdout/stderr,
 * which Render captures and lets you search by field.
 *
 *   log.warn('ai.retry', { attempt: 1, status: 429 })
 *   → {"ts":"…","level":"warn","event":"ai.retry","attempt":1,"status":429}
 *
 * Fields must be identifiers and measurements only (user, school, assignment
 * and request ids, statuses, durations, sizes). Never pass prompts, answers,
 * file contents, emails, names or tokens.
 *
 * Level comes from LOG_LEVEL (debug | info | warn | error | silent). The
 * default is `info`, except under `bun test`, where it is `silent` so suites
 * stay readable.
 */
import { AsyncLocalStorage } from 'node:async_hooks'
import { env } from './env'

export type LogLevel = 'debug' | 'info' | 'warn' | 'error'
export type LogFields = Record<string, unknown>
export type LogEntry = { ts: string; level: LogLevel; event: string } & LogFields

const RANK: Record<LogLevel | 'silent', number> = { debug: 10, info: 20, warn: 30, error: 40, silent: 100 }
const MAX_MESSAGE = 500
const STACK_LINES = 5

let warnedInvalidLevel = false

function threshold(): number {
  const configured = env('LOG_LEVEL')?.toLowerCase()
  // hasOwn, not `in`: "constructor" or "toString" must not count as a level.
  if (configured && Object.hasOwn(RANK, configured)) return RANK[configured as keyof typeof RANK]
  if (configured && !warnedInvalidLevel) {
    // Set first: the warning below calls threshold() again.
    warnedInvalidLevel = true
    log.warn('logger.invalid_level', { configured, using: 'info', allowed: Object.keys(RANK) })
  }
  return process.env.NODE_ENV === 'test' && !configured ? RANK.silent : RANK.info
}

/**
 * The request being handled, so lines written deep inside services carry the
 * same requestId as the access line without threading it through every call.
 */
const requestContext = new AsyncLocalStorage<{ requestId: string }>()

export function withRequestId<T>(requestId: string, fn: () => T): T {
  return requestContext.run({ requestId }, fn)
}

export function currentRequestId(): string | undefined {
  return requestContext.getStore()?.requestId
}

let sink: ((entry: LogEntry) => void) | null = null

/** Test-only: receive entries instead of printing them. Pass null to restore. */
export function __setLogSink(next: ((entry: LogEntry) => void) | null): void {
  sink = next
}

export interface SerializedError {
  name: string
  message: string
  stack?: string[]
  sqlstate?: string
  cause?: { name: string; message: string }
}

/**
 * Quoted fragments in an error message are usually someone's data: Bun's
 * JSON.parse quotes the token it choked on (part of a model reply or a stored
 * file), Postgres quotes the input it rejected. Keep the message's shape, drop
 * what was inside the quotes.
 */
const QUOTED = /(["'`])[^"'`\n]*\1/g
function redactMessage(message: string): string {
  return message.replace(QUOTED, '$1…$1').slice(0, MAX_MESSAGE)
}

/** Turn anything thrown into a small, JSON-safe summary. */
export function serializeError(err: unknown): SerializedError {
  if (!(err instanceof Error)) return { name: 'NonError', message: redactMessage(String(err)) }
  const out: SerializedError = { name: err.name, message: redactMessage(err.message) }
  // The first stack line repeats the message; keep only the frames.
  const frames = err.stack?.split('\n').slice(1, STACK_LINES + 1).map((l) => l.trim()).filter(Boolean)
  if (frames?.length) out.stack = frames
  const sqlstate = (err as { sqlstate?: unknown }).sqlstate
  if (typeof sqlstate === 'string') out.sqlstate = sqlstate
  // Wrapping errors ("requires teacher review") keep the real reason here.
  if (err.cause !== undefined) {
    out.cause = err.cause instanceof Error
      ? { name: err.cause.name, message: redactMessage(err.cause.message) }
      : { name: 'NonError', message: redactMessage(String(err.cause)) }
  }
  return out
}

/**
 * Just the error's class name. For catches whose message may quote user text
 * (JSON.parse of a model reply, an FTS syntax error naming a search term).
 */
export function errorName(err: unknown): string {
  return err instanceof Error ? err.name : 'NonError'
}

/** Keys the logger owns; a field with one of these names is dropped rather than overwriting it. */
const RESERVED = new Set(['ts', 'level', 'event', 'requestId'])

/** Errors become summaries, also one level down (`{ provider: { error } }`), since JSON.stringify turns an Error into {}. */
function normalize(value: unknown, depth = 0): unknown {
  if (value instanceof Error) return serializeError(value)
  if (depth > 0 || value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) return value.map((v) => normalize(v, depth + 1))
  if (Object.getPrototypeOf(value) !== Object.prototype) return value
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, normalize(v, depth + 1)]))
}

function write(level: LogLevel, event: string, fields: LogFields = {}, force = false): void {
  if (!force && RANK[level] < threshold()) return
  const entry: LogEntry = { ts: new Date().toISOString(), level, event }
  const requestId = currentRequestId()
  if (requestId) entry.requestId = requestId
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined || RESERVED.has(key)) continue
    entry[key] = normalize(value)
  }
  if (sink) return sink(entry)
  let line: string
  try {
    line = JSON.stringify(entry)
  } catch {
    // Circular or BigInt field: keep the event rather than losing it.
    line = JSON.stringify({ ts: entry.ts, level, event, logError: 'unserializable fields' })
  }
  if (level === 'error') console.error(line)
  else console.log(line)
}

export const log = {
  debug: (event: string, fields?: LogFields) => write('debug', event, fields),
  info: (event: string, fields?: LogFields) => write('info', event, fields),
  warn: (event: string, fields?: LogFields) => write('warn', event, fields),
  error: (event: string, fields?: LogFields) => write('error', event, fields),
  /** An error line written whatever LOG_LEVEL says: the cause of a crash must never be lost. */
  crash: (event: string, fields?: LogFields) => write('error', event, fields, true),
}
