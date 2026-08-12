/**
 * Blank environment variables must behave as unset.
 *
 * `.env` files list optional settings as `DATA_DIR=` with nothing after the
 * equals sign, and Bun loads that as `""` — a *defined* value. The usual
 * `process.env.X ?? fallback` therefore keeps the empty string and the default
 * never applies. In production that produced `mkdirSync("")` (ENOENT, server
 * dead at import) and `existsSync("")` (zero SEP indices imported, blank topic
 * picker, no visible error).
 */
import { describe, expect, test, afterEach } from 'bun:test'
import { env, envList, envNumber, envOr } from '../../src/utils/env'

const KEY = 'ARCADIA_ENV_SPEC'
afterEach(() => { delete process.env[KEY] })

describe('env', () => {
  test('unset is undefined', () => {
    expect(env(KEY)).toBeUndefined()
  })

  test('blank is treated as unset — the bug this guards', () => {
    process.env[KEY] = ''
    expect(env(KEY)).toBeUndefined()
  })

  test('whitespace-only is treated as unset', () => {
    process.env[KEY] = '   '
    expect(env(KEY)).toBeUndefined()
  })

  test('a real value is returned, trimmed', () => {
    process.env[KEY] = '  /tmp/data  '
    expect(env(KEY)).toBe('/tmp/data')
  })
})

describe('envOr / envNumber / envList', () => {
  test('blank falls back instead of yielding an empty path', () => {
    process.env[KEY] = ''
    expect(envOr(KEY, '/default')).toBe('/default')
  })

  test('envNumber falls back on blank and on non-numeric', () => {
    process.env[KEY] = ''
    expect(envNumber(KEY, 3001)).toBe(3001)
    process.env[KEY] = 'abc'
    expect(envNumber(KEY, 3001)).toBe(3001)
    process.env[KEY] = '8080'
    expect(envNumber(KEY, 3001)).toBe(8080)
  })

  test('envList drops blank entries rather than emitting empty origins', () => {
    process.env[KEY] = ''
    expect(envList(KEY)).toEqual([])
    process.env[KEY] = 'https://a.com, ,https://b.com,'
    expect(envList(KEY)).toEqual(['https://a.com', 'https://b.com'])
  })
})
