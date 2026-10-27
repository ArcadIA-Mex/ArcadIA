import { afterEach, beforeEach, expect, mock, test } from 'bun:test'
import { __resetAIState, callAI } from '../../src/services/openai'

const realFetch = globalThis.fetch
const savedKey = process.env.OPENROUTER_API_KEY
const ok = (text: string) => new Response(JSON.stringify({ choices: [{ message: { content: text } }], usage: { total_tokens: 42 } }), { status: 200 })

beforeEach(() => {
  __resetAIState()
  process.env.OPENROUTER_API_KEY = 'test-key-that-is-long-enough'
})
afterEach(() => {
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
