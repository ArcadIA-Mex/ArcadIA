import { errorName, log } from './logger'

/**
 * Parse a JSON column, falling back when the stored value is damaged.
 *
 * The fallback keeps the page working; the `data.parse_failed` line says which
 * row needs repair. Only the table, row id and error class are logged, never
 * the stored text.
 */
export function parseStoredJson<T>(raw: string | null | undefined, fallback: T, where: { table: string; rowId: string }): T {
  // Empty means never set, not damaged.
  if (!raw) return fallback
  try {
    return JSON.parse(raw) as T
  } catch (err) {
    log.warn('data.parse_failed', { ...where, errorClass: errorName(err) })
    return fallback
  }
}
