import { afterEach, describe, expect, test } from 'bun:test'
import { currentRequestId, errorName, log, serializeError, __setLogSink, withRequestId, type LogEntry } from '../../src/utils/logger'

function capture(): LogEntry[] {
  const entries: LogEntry[] = []
  __setLogSink((e) => entries.push(e))
  return entries
}

afterEach(() => {
  __setLogSink(null)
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

  test('an unknown LOG_LEVEL falls back to info and says so once', () => {
    for (const configured of ['verbose', 'constructor']) {
      process.env.LOG_LEVEL = configured
      const entries = capture()
      log.debug('hidden')
      log.info('shown')
      expect(entries.map((e) => e.event).filter((e) => e !== 'logger.invalid_level')).toEqual(['shown'])
    }
  })

  test('a field cannot overwrite the logger\'s own keys', () => {
    process.env.LOG_LEVEL = 'info'
    const entries = capture()
    log.warn('real.event', { event: 'fake', level: 'debug', ts: 'then', requestId: 'spoofed' })
    expect(entries[0]).toMatchObject({ event: 'real.event', level: 'warn' })
    expect(entries[0].ts).not.toBe('then')
    expect('requestId' in entries[0]).toBe(false)
  })

  test('errors one level down are serialized too', () => {
    process.env.LOG_LEVEL = 'info'
    const entries = capture()
    log.error('x', { provider: { error: new RangeError('deep') }, list: [new TypeError('item')] })
    expect(entries[0].provider).toEqual({ error: expect.objectContaining({ name: 'RangeError', message: 'deep' }) })
    expect(entries[0].list).toEqual([expect.objectContaining({ name: 'TypeError' })])
  })

  test('crash lines are written even when logging is silenced', () => {
    process.env.LOG_LEVEL = 'silent'
    const entries = capture()
    log.error('dropped')
    log.crash('process.uncaught', { kind: 'exception' })
    expect(entries.map((e) => [e.event, e.level])).toEqual([['process.uncaught', 'error']])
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

  test('drops quoted fragments, which are usually someone\'s data', () => {
    expect(serializeError(new SyntaxError('JSON Parse error: Unexpected identifier "Mi respuesta"')).message)
      .toBe('JSON Parse error: Unexpected identifier "…"')
    expect(serializeError(new Error("invalid input syntax for type uuid: 'abc@x.mx'")).message)
      .toBe("invalid input syntax for type uuid: '…'")
  })

  test('keeps the cause of a wrapping error', () => {
    const out = serializeError(new Error('Rubric grading requires teacher review', { cause: new SyntaxError('Unexpected "x"') }))
    expect(out.cause).toEqual({ name: 'SyntaxError', message: 'Unexpected "…"' })
  })
})

describe('request context', () => {
  test('lines written inside withRequestId carry that id, and a field cannot replace it', async () => {
    process.env.LOG_LEVEL = 'info'
    const entries = capture()
    await withRequestId('req-ctx-0001', async () => {
      await Promise.resolve()
      log.info('inner')
      log.info('override', { requestId: 'explicit' })
    })
    log.info('outside')
    expect(entries.map((e) => [e.event, e.requestId])).toEqual([
      ['inner', 'req-ctx-0001'], ['override', 'req-ctx-0001'], ['outside', undefined],
    ])
    expect(currentRequestId()).toBeUndefined()
  })
})

test('errorName returns only the class name', () => {
  expect(errorName(new SyntaxError('Unexpected token "student text"'))).toBe('SyntaxError')
  expect(errorName('x')).toBe('NonError')
})
