/**
 * Read an environment variable, treating blank as unset.
 *
 * `.env` files list optional settings as `DATA_DIR=` with nothing after the
 * equals sign. Bun loads that as `""`, which is a *defined* value — so the
 * usual `process.env.X ?? fallback` keeps the empty string and the default
 * never applies. Downstream that becomes `mkdirSync("")` (ENOENT, server dead
 * at import) or `existsSync("")` (silently zero SEP indices imported).
 *
 * Anything blank or whitespace-only is therefore treated as absent.
 */
export function env(name: string): string | undefined {
  const raw = process.env[name]
  if (raw === undefined) return undefined
  const trimmed = raw.trim()
  return trimmed.length > 0 ? trimmed : undefined
}

/** Same, with a default for when the variable is unset or blank. */
export function envOr(name: string, fallback: string): string {
  return env(name) ?? fallback
}

/** Numeric variant; falls back when unset, blank, or not a finite number. */
export function envNumber(name: string, fallback: number): number {
  const raw = env(name)
  if (raw === undefined) return fallback
  const n = Number(raw)
  return Number.isFinite(n) ? n : fallback
}

/** Comma-separated list; blank entries dropped. */
export function envList(name: string): string[] {
  return (env(name) ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
}
