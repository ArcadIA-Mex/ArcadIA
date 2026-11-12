import { afterEach, describe, expect, test } from 'bun:test'
import { currentRequestId, errorName, log, serializeError, setLogSink, withRequestId, type LogEntry } from '../../src/utils/logger'

function capture(): LogEntry[] {
  const entries: LogEntry[] = []
  setLogSink((e) => entries.push(e))
  return entries
}

afterEach(() => {
  setLogSink(null)
  delete process.env.LOG_LEVEL
})

describe('logger', () => {
  test('is silent under bun test unless LOG_LEVEL is set', () => {
    const entries = capture()
    log.error('should.not.appear')
    expect(entries).toEqual([])
  })

  test('writes an entry with ts, level, event and fields', () => {
    process.env.LOG_LEVEL = 'debug'
    const entries = capture()
    log.info('thing.happened', { userId: 'u1', count: 3 })
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({ level: 'info', event: 'thing.happened', userId: 'u1', count: 3 })
    expect(Date.parse(entries[0].ts)).not.toBeNaN()
  })

  test('drops entries below LOG_LEVEL', () => {
    process.env.LOG_LEVEL = 'warn'
    const entries = capture()
    log.debug('a')
    log.info('b')
    log.warn('c')
    log.error('d')
    expect(entries.map((e) => e.event)).toEqual(['c', 'd'])
  })

  test('omits undefined fields and serializes Error fields', () => {
    process.env.LOG_LEVEL = 'info'
    const entries = capture()
    log.error('x', { userId: undefined, error: new TypeError('boom') })
    expect('userId' in entries[0]).toBe(false)
    expect(entries[0].error).toMatchObject({ name: 'TypeError', message: 'boom' })
  })

  test('an unknown LOG_LEVEL falls back to the default', () => {
    process.env.LOG_LEVEL = 'verbose'
    const entries = capture()
    log.error('x')
    expect(entries).toEqual([])
  })
})

describe('serializeError', () => {
  test('keeps name, a truncated message and a few stack frames', () => {
    const err = new Error('m'.repeat(2000))
    const out = serializeError(err)
    expect(out.name).toBe('Error')
    expect(out.message).toHaveLength(500)
    expect(out.stack!.length).toBeGreaterThan(0)
    expect(out.stack!.length).toBeLessThanOrEqual(5)
    expect(out.stack!.some((l) => l.includes('m'.repeat(50)))).toBe(false)
  })

  test('includes a database sqlstate when present', () => {
    const err = Object.assign(new Error('dup'), { sqlstate: '23505' })
    expect(serializeError(err).sqlstate).toBe('23505')
  })

  test('handles non-Error throws', () => {
    expect(serializeError('plain')).toEqual({ name: 'NonError', message: 'plain' })
  })
})

describe('request context', () => {
  test('lines written inside withRequestId carry that id; explicit fields still win', async () => {
    process.env.LOG_LEVEL = 'info'
    const entries = capture()
    await withRequestId('req-ctx-0001', async () => {
      await Promise.resolve()
      log.info('inner')
      log.info('override', { requestId: 'explicit' })
    })
    log.info('outside')
    expect(entries.map((e) => [e.event, e.requestId])).toEqual([
      ['inner', 'req-ctx-0001'], ['override', 'explicit'], ['outside', undefined],
    ])
    expect(currentRequestId()).toBeUndefined()
  })
})

test('errorName returns only the class name', () => {
  expect(errorName(new SyntaxError('Unexpected token "student text"'))).toBe('SyntaxError')
  expect(errorName('x')).toBe('NonError')
})
