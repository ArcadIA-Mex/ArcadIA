import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from 'bun:test'
import { __activeAICalls, __resetAIState, callAI, setAIHandler, type AICallOptions } from '../../src/services/openai'
import { __setLogSink, withRequestId, type LogEntry } from '../../src/utils/logger'

const realFetch = globalThis.fetch
const savedKey = process.env.OPENROUTER_API_KEY
const ok = (text: string) => new Response(JSON.stringify({ choices: [{ message: { content: text } }], usage: { total_tokens: 42 } }), { status: 200 })

beforeEach(() => {
  __resetAIState()
  process.env.OPENROUTER_API_KEY = 'test-key-that-is-long-enough'
})
afterEach(() => {
  __resetAIState()
  globalThis.fetch = realFetch
  if (savedKey === undefined) delete process.env.OPENROUTER_API_KEY
  else process.env.OPENROUTER_API_KEY = savedKey
})

test('sends a chat completion to OpenRouter and returns the text and token count', async () => {
  const fetchMock = mock(async () => ok('Hola'))
  globalThis.fetch = fetchMock as unknown as typeof fetch
  const result = await callAI({ systemPrompt: 'sys', userMessage: 'hi', maxTokens: 50 })
  expect(result).toEqual({ text: 'Hola', tokensUsed: 42, fromCache: false })
  const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
  expect(url).toBe('https://openrouter.ai/api/v1/chat/completions')
  expect((init.headers as Record<string, string>).Authorization).toBe('Bearer test-key-that-is-long-enough')
  expect(JSON.parse(String(init.body))).toMatchObject({ model: 'openai/gpt-4o-mini', max_tokens: 50, messages: [{ role: 'system', content: 'sys' }, { role: 'user', content: 'hi' }] })
})

test('retries rate limits and server errors, then succeeds', async () => {
  const responses = [new Response('', { status: 429 }), new Response('', { status: 503 }), ok('after retries')]
  const fetchMock = mock(async () => responses.shift()!)
  globalThis.fetch = fetchMock as unknown as typeof fetch
  expect((await callAI({ systemPrompt: 's', userMessage: 'u' })).text).toBe('after retries')
  expect(fetchMock).toHaveBeenCalledTimes(3)
})

test('does not retry a client error and gives up after two retries', async () => {
  const badRequest = mock(async () => new Response('', { status: 400 }))
  globalThis.fetch = badRequest as unknown as typeof fetch
  await expect(callAI({ systemPrompt: 's', userMessage: 'u' })).rejects.toThrow('status 400')
  expect(badRequest).toHaveBeenCalledTimes(1)

  const alwaysDown = mock(async () => new Response('', { status: 502 }))
  globalThis.fetch = alwaysDown as unknown as typeof fetch
  await expect(callAI({ systemPrompt: 's', userMessage: 'u' })).rejects.toThrow('status 502')
  expect(alwaysDown).toHaveBeenCalledTimes(3)
})

test('sends images as a multimodal message', async () => {
  const fetchMock = mock(async () => ok('una imagen'))
  globalThis.fetch = fetchMock as unknown as typeof fetch
  await callAI({ systemPrompt: 's', userMessage: 'describe', image: { base64: 'QUJD', mediaType: 'image/png' } })
  const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
  expect(JSON.parse(String(init.body)).messages[1].content).toEqual([
    { type: 'text', text: 'describe' },
    { type: 'image_url', image_url: { url: 'data:image/png;base64,QUJD' } },
  ])
})

const bodyOf = (fetchMock: ReturnType<typeof mock>, call = 0) =>
  JSON.parse(String((fetchMock.mock.calls[call] as unknown as [string, RequestInit])[1].body))

const schema = { type: 'object', properties: { kind: { type: 'string' } }, required: ['kind'], additionalProperties: false }

// What OpenRouter answers when `require_parameters` filters out every provider.
const noProviderForParameters = () => new Response(JSON.stringify({
  error: {
    message: 'No endpoints found that can handle the requested parameters. To learn more about provider routing, visit: https://openrouter.ai/docs/guides/routing/provider-selection',
    code: 404,
    metadata: { routing_funnel: [], failed_routing_step: 'Filter by Parameters' },
  },
}), { status: 404 })

test('sends history in order between the system prompt and the final user message', async () => {
  const fetchMock = mock(async () => ok('ok'))
  globalThis.fetch = fetchMock as unknown as typeof fetch
  const history = [
    { role: 'user' as const, content: 'first' },
    { role: 'assistant' as const, content: 'second' },
    // A stored row can carry more than role and content; only those two are sent.
    { role: 'user' as const, content: 'third', id: 'msg_1' },
  ]
  await callAI({ systemPrompt: 'sys', messages: history, userMessage: 'now' })
  expect(bodyOf(fetchMock).messages).toEqual([
    { role: 'system', content: 'sys' },
    { role: 'user', content: 'first' },
    { role: 'assistant', content: 'second' },
    { role: 'user', content: 'third' },
    { role: 'user', content: 'now' },
  ])
})

test('leaves response_format and provider out unless a schema is asked for', async () => {
  const fetchMock = mock(async () => ok('plain'))
  globalThis.fetch = fetchMock as unknown as typeof fetch
  await callAI({ systemPrompt: 's', userMessage: 'u' })
  const body = bodyOf(fetchMock)
  expect(body).not.toHaveProperty('response_format')
  expect(body).not.toHaveProperty('provider')
})

test('asks OpenRouter for strict JSON schema output from providers that support it', async () => {
  const fetchMock = mock(async () => ok('{"kind":"actions"}'))
  globalThis.fetch = fetchMock as unknown as typeof fetch
  const result = await callAI({ systemPrompt: 's', userMessage: 'u', responseFormat: { name: 'resolver', schema } })
  expect(result.text).toBe('{"kind":"actions"}')
  expect(fetchMock).toHaveBeenCalledTimes(1)
  expect(bodyOf(fetchMock)).toMatchObject({
    model: 'openai/gpt-4o-mini',
    max_tokens: 600,
    temperature: 0.3,
    response_format: { type: 'json_schema', json_schema: { name: 'resolver', strict: true, schema } },
    provider: { require_parameters: true },
  })
})

test('retries once without the schema when no provider supports it', async () => {
  const warn = spyOn(console, 'warn').mockImplementation(() => {})
  const responses = [noProviderForParameters(), ok('{"kind":"clarify"}')]
  const fetchMock = mock(async () => responses.shift()!)
  globalThis.fetch = fetchMock as unknown as typeof fetch
  const history = [{ role: 'assistant' as const, content: 'earlier' }]
  const result = await callAI({ systemPrompt: 's', messages: history, userMessage: 'u', responseFormat: { name: 'resolver', schema } })
  warn.mockRestore()
  expect(result.text).toBe('{"kind":"clarify"}')
  expect(fetchMock).toHaveBeenCalledTimes(2)
  const fallback = bodyOf(fetchMock, 1)
  expect(fallback).not.toHaveProperty('response_format')
  expect(fallback).not.toHaveProperty('provider')
  expect(fallback.messages).toEqual(bodyOf(fetchMock, 0).messages)
  expect(__activeAICalls()).toBe(0)
})

test('does not fall back on a 404 that is not about unsupported parameters', async () => {
  const fetchMock = mock(async () => new Response(JSON.stringify({ error: { message: 'No endpoints found for some/model.', code: 404 } }), { status: 404 }))
  globalThis.fetch = fetchMock as unknown as typeof fetch
  await expect(callAI({ systemPrompt: 's', userMessage: 'u', model: 'some/model', responseFormat: { name: 'resolver', schema } })).rejects.toThrow('status 404')
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

test('hands messages and responseFormat to the test handler', async () => {
  const seen: AICallOptions[] = []
  setAIHandler(async (opts) => { seen.push(opts); return { text: '{}', tokensUsed: 0, fromCache: false } })
  const messages = [{ role: 'user' as const, content: 'hola' }, { role: 'assistant' as const, content: '¿qué clase?' }]
  await callAI({ systemPrompt: 's', messages, userMessage: '3B', responseFormat: { name: 'resolver', schema } })
  expect(seen).toHaveLength(1)
  expect(seen[0].messages).toEqual(messages)
  expect(seen[0].userMessage).toBe('3B')
  expect(seen[0].responseFormat).toEqual({ name: 'resolver', schema })
})

describe('logging', () => {
  let entries: LogEntry[] = []
  beforeEach(() => {
    process.env.LOG_LEVEL = 'debug'
    entries = []
    __setLogSink((e) => entries.push(e))
  })
  afterEach(() => {
    __setLogSink(null)
    delete process.env.LOG_LEVEL
  })

  test('logs each retry and a debug line for the successful call, under the request id', async () => {
    const responses = [new Response('', { status: 429 }), ok('fine')]
    globalThis.fetch = mock(async () => responses.shift()!) as unknown as typeof fetch
    await withRequestId('req-ai-0001', () => callAI({ systemPrompt: 's', userMessage: 'secret student question' }))
    expect(entries.map((e) => e.event)).toEqual(['ai.retry', 'ai.call'])
    expect(entries[0]).toMatchObject({ level: 'warn', status: 429, attempt: 1, model: 'openai/gpt-4o-mini', requestId: 'req-ai-0001' })
    expect(entries[1]).toMatchObject({ level: 'debug', attempts: 2, tokens: 42, requestId: 'req-ai-0001' })
    expect(JSON.stringify(entries)).not.toContain('secret student question')
  })

  test('a final failure logs the provider code and message, never the flagged input', async () => {
    const body = JSON.stringify({ error: { code: 403, message: 'Input was flagged', metadata: { flagged_input: 'student text here' } } })
    globalThis.fetch = mock(async () => new Response(body, { status: 403 })) as unknown as typeof fetch
    await expect(callAI({ systemPrompt: 's', userMessage: 'u' })).rejects.toThrow('status 403')
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({ level: 'error', event: 'ai.failed', status: 403, attempts: 1, provider: { code: 403, message: 'Input was flagged' } })
    expect(JSON.stringify(entries)).not.toContain('student text here')
  })

  test('a network failure after all retries logs once at error with the error name', async () => {
    globalThis.fetch = mock(async () => { throw new TypeError('fetch failed') }) as unknown as typeof fetch
    await expect(callAI({ systemPrompt: 's', userMessage: 'u' })).rejects.toThrow('fetch failed')
    expect(entries.map((e) => `${e.event}:${e.level}`)).toEqual(['ai.retry:warn', 'ai.retry:warn', 'ai.failed:error'])
    expect(entries[2]).toMatchObject({ attempts: 3, errorClass: 'TypeError' })
  })

  test('an unsupported JSON schema logs one schema warning, not a failure', async () => {
    const responses = [noProviderForParameters(), ok('{"kind":"clarify"}')]
    globalThis.fetch = mock(async () => responses.shift()!) as unknown as typeof fetch
    await callAI({ systemPrompt: 's', userMessage: 'u', responseFormat: { name: 'resolver', schema } })
    expect(entries.map((e) => `${e.event}:${e.level}`)).toEqual(['ai.schema_unsupported:warn', 'ai.call:debug'])
    expect(entries[0]).toMatchObject({ model: 'openai/gpt-4o-mini', schema: 'resolver' })
  })

  test('a request the caller cancels is not logged as a failure', async () => {
    const controller = new AbortController()
    globalThis.fetch = mock(async () => { controller.abort(); throw new DOMException('aborted', 'AbortError') }) as unknown as typeof fetch
    await expect(callAI({ systemPrompt: 's', userMessage: 'u', signal: controller.signal })).rejects.toThrow()
    expect(entries.filter((e) => e.event.startsWith('ai.'))).toEqual([])
  })
})

describe('web search', () => {
  const withCitations = (text: string, annotations: unknown[]) =>
    new Response(JSON.stringify({ choices: [{ message: { content: text, annotations } }], usage: { total_tokens: 99 } }), { status: 200 })
  const cite = (url: unknown, title: unknown = 'Página') => ({ type: 'url_citation', url_citation: { url, title } })
  const sentBody = (fetchMock: ReturnType<typeof mock>, call = 0) =>
    JSON.parse(String((fetchMock.mock.calls[call] as unknown as [string, RequestInit])[1].body))
  afterEach(() => {
    __setLogSink(null)
    delete process.env.LOG_LEVEL
    delete process.env.WEB_SEARCH_ENGINE
    delete process.env.WEB_SEARCH_MAX_RESULTS
    delete process.env.WEB_SEARCH_COUNTRY
  })

  test('sends the openrouter:web_search tool with the allowed sites, the engine and Mexico as location', async () => {
    const fetchMock = mock(async () => withCitations('{}', []))
    globalThis.fetch = fetchMock as unknown as typeof fetch
    await callAI({ systemPrompt: 's', userMessage: 'u', webSearch: { scope: 'library', allowedDomains: ['nasa.gov', 'unam.mx'] } })
    expect(sentBody(fetchMock).tools).toEqual([{ type: 'openrouter:web_search', parameters: {
      engine: 'exa', max_results: 5, allowed_domains: ['nasa.gov', 'unam.mx'], user_location: { type: 'approximate', country: 'MX' },
    } }])
  })

  test('takes the engine, result count and country from the environment, ignoring bad counts', async () => {
    process.env.WEB_SEARCH_ENGINE = 'parallel'
    process.env.WEB_SEARCH_MAX_RESULTS = '3'
    process.env.WEB_SEARCH_COUNTRY = 'none'
    const fetchMock = mock(async () => withCitations('{}', []))
    globalThis.fetch = fetchMock as unknown as typeof fetch
    await callAI({ systemPrompt: 's', userMessage: 'u', webSearch: { scope: 'external' } })
    expect(sentBody(fetchMock).tools[0].parameters).toEqual({ engine: 'parallel', max_results: 3 })

    process.env.WEB_SEARCH_MAX_RESULTS = '50'
    await callAI({ systemPrompt: 's', userMessage: 'u', webSearch: { scope: 'external' } })
    expect(sentBody(fetchMock, 1).tools[0].parameters.max_results).toBe(5)
  })

  test('returns the cited pages from the annotations, once each, only http(s) links', async () => {
    globalThis.fetch = mock(async () => withCitations('respuesta', [
      cite('https://ciencia.nasa.gov/fotosintesis', ' Fotosíntesis '),
      cite('https://ciencia.nasa.gov/fotosintesis', 'Repetida'),
      cite('javascript:alert(1)'),
      cite(42),
      { type: 'file_citation', url_citation: { url: 'https://unam.mx/x' } },
      cite('http://unam.mx/biologia', null),
    ])) as unknown as typeof fetch
    const result = await callAI({ systemPrompt: 's', userMessage: 'u', webSearch: { scope: 'library' } })
    expect(result).toEqual({ text: 'respuesta', tokensUsed: 99, fromCache: false, citations: [
      { url: 'https://ciencia.nasa.gov/fotosintesis', title: 'Fotosíntesis' },
      { url: 'http://unam.mx/biologia', title: '' },
    ] })
  })

  test('without webSearch, no tool is sent and no citations are returned', async () => {
    const fetchMock = mock(async () => withCitations('hola', [cite('https://nasa.gov')]))
    globalThis.fetch = fetchMock as unknown as typeof fetch
    const result = await callAI({ systemPrompt: 's', userMessage: 'u' })
    expect(sentBody(fetchMock).tools).toBeUndefined()
    expect(result.citations).toBeUndefined()
  })

  test('a search refused as a bad request is retried once without the location, and logged', async () => {
    process.env.LOG_LEVEL = 'debug'
    const entries: LogEntry[] = []
    __setLogSink(e => entries.push(e))
    const responses = [new Response(JSON.stringify({ error: { code: 400, message: 'unknown field user_location' } }), { status: 400 }), withCitations('ok', [cite('https://nasa.gov/a')])]
    const fetchMock = mock(async () => responses.shift()!)
    globalThis.fetch = fetchMock as unknown as typeof fetch
    const result = await callAI({ systemPrompt: 's', userMessage: 'u', webSearch: { scope: 'library', allowedDomains: ['nasa.gov'] } })
    expect(result.citations).toEqual([{ url: 'https://nasa.gov/a', title: 'Página' }])
    expect(sentBody(fetchMock, 1).tools[0].parameters.user_location).toBeUndefined()
    expect(entries.find(e => e.event === 'web_search.location_rejected')).toMatchObject({ level: 'warn', scope: 'library' })
  })

  test('any other bad request is not retried without the location', async () => {
    process.env.LOG_LEVEL = 'debug'
    const entries: LogEntry[] = []
    __setLogSink(e => entries.push(e))
    const badRequest = mock(async () => new Response(JSON.stringify({ error: { code: 400, message: 'context length exceeded' } }), { status: 400 }))
    globalThis.fetch = badRequest as unknown as typeof fetch
    await expect(callAI({ systemPrompt: 's', userMessage: 'u', webSearch: { scope: 'library', allowedDomains: ['nasa.gov'] } })).rejects.toThrow('status 400')
    expect(badRequest).toHaveBeenCalledTimes(1)
    expect(entries.some(e => e.event === 'web_search.location_rejected')).toBe(false)
  })

  test('logs each search with counts only, and warns when the model cited nothing', async () => {
    process.env.LOG_LEVEL = 'debug'
    const entries: LogEntry[] = []
    __setLogSink(e => entries.push(e))
    globalThis.fetch = mock(async () => withCitations('sin buscar', [])) as unknown as typeof fetch
    await callAI({ systemPrompt: 's', userMessage: 'una pregunta privada', webSearch: { scope: 'external' } })
    const call = entries.find(e => e.event === 'web_search.call')!
    expect(call).toMatchObject({ level: 'info', scope: 'external', engine: 'exa', allowedDomains: 0, citations: 0, tokens: 99 })
    expect(JSON.stringify(call)).not.toContain('una pregunta privada')
    expect(entries.find(e => e.event === 'web_search.no_citations')).toMatchObject({ level: 'warn', scope: 'external' })
  })
})
