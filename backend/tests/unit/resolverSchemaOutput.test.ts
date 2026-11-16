/**
 * The resolver asks for strict JSON schema output and sends the conversation as real
 * chat turns, and still parses a plain text reply when no provider supports the schema.
 */
import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from 'bun:test'
import { ASSISTANT_INTENTS, ASSISTANT_QUESTION_TYPES, parseResolverOutput, type ResolvedAction } from '@shared/assistant/contract'
import { __resetAIState, setAIHandler, type AICallOptions } from '../../src/services/openai'
import { RESOLVER_HISTORY_MESSAGES, RESOLVER_RESPONSE_FORMAT, resolveMessage, type ResolverInput } from '../../src/services/assistant/resolver'

const action: ResolvedAction = {
  intent: 'create_quiz', classRef: 'C1', topic: 'Fracciones', instructions: null, questionCount: 5, questionTypes: [],
  resourceRef: null, fileRefs: [], editMode: null, minutes: null, date: null, topics: [],
}
const input = (extra: Partial<ResolverInput> = {}): ResolverInput => ({
  language: 'es', today: '2026-11-07', message: 'Haz un cuestionario de fracciones', history: [],
  classes: [{ ref: 'C1', label: '7° A · Matemáticas' }], selectedClass: 'C1', recentResources: [], files: [], ...extra,
})

function recordReplies(...texts: string[]): AICallOptions[] {
  const calls: AICallOptions[] = []
  setAIHandler(async opts => {
    calls.push(opts)
    return { text: texts[Math.min(calls.length - 1, texts.length - 1)]!, tokensUsed: 1, fromCache: false }
  })
  return calls
}

beforeEach(() => __resetAIState())
afterEach(() => __resetAIState())

describe('the response schema', () => {
  test('is strict: every object closed and every property required', () => {
    const objects: Array<Record<string, any>> = []
    const walk = (node: Record<string, any>) => {
      if ([node.type].flat().includes('object')) objects.push(node)
      for (const child of Object.values(node.properties ?? {})) walk(child as Record<string, any>)
      if (node.items) walk(node.items)
    }
    walk(RESOLVER_RESPONSE_FORMAT.schema)
    expect(objects).toHaveLength(3)
    for (const node of objects) {
      expect(node.additionalProperties).toBe(false)
      expect([...node.required].sort()).toEqual(Object.keys(node.properties).sort())
    }
    expect(RESOLVER_RESPONSE_FORMAT.name).toMatch(/^[a-zA-Z0-9_-]{1,64}$/)
  })

  test('names the same intents and question types as the contract', () => {
    const item = (RESOLVER_RESPONSE_FORMAT.schema as any).properties.actions.items.properties
    expect(item.intent.enum).toEqual([...ASSISTANT_INTENTS])
    expect(item.questionTypes.items.enum).toEqual([...ASSISTANT_QUESTION_TYPES])
    expect(item.intent.enum).not.toContain('publish')
  })

  test('a reply in the schema shape, nulls included, passes the validator', () => {
    expect(parseResolverOutput({ kind: 'actions', actions: [action], clarification: null })).toEqual({ kind: 'actions', actions: [action] })
    expect(parseResolverOutput({ kind: 'clarify', actions: null, clarification: { question: '¿Qué clase?', options: ['7° A'] } }))
      .toEqual({ kind: 'clarify', clarification: { question: '¿Qué clase?', options: ['7° A'] } })
    // The schema can't cap the action count or forbid a publish action; the validator still does.
    expect(parseResolverOutput({ kind: 'actions', actions: [action, action, action, action], clarification: null })).toBeNull()
    expect(parseResolverOutput({ kind: 'actions', actions: [{ ...action, intent: 'publish' }], clarification: null })).toBeNull()
  })
})

describe('resolveMessage', () => {
  test('passes the schema and the last messages as real chat turns', async () => {
    const calls = recordReplies(JSON.stringify({ kind: 'actions', actions: [action], clarification: null }))
    const history = Array.from({ length: 14 }, (_, i) => ({ role: i % 2 ? 'assistant' as const : 'user' as const, text: `mensaje ${i}` }))
    expect(await resolveMessage(input({ history }))).toEqual({ kind: 'actions', actions: [action] })
    expect(calls).toHaveLength(1)
    const [call] = calls
    expect(call!.responseFormat).toBe(RESOLVER_RESPONSE_FORMAT)
    expect(call!.temperature).toBe(0)
    expect(call!.messages).toEqual(history.slice(-RESOLVER_HISTORY_MESSAGES).map(line => ({ role: line.role, content: line.text })))
    expect(call!.messages).toHaveLength(10)
    // History is no longer pasted into the prompt; the user turn is only the current request.
    const request = JSON.parse(call!.userMessage)
    expect(request).not.toHaveProperty('history')
    expect(request.message).toBe('Haz un cuestionario de fracciones')
    expect(call!.userMessage).not.toContain('mensaje 13')
  })

  test('the prompt-and-parse path still reads fenced JSON and replies without the null fields', async () => {
    for (const text of [
      '```json\n' + JSON.stringify({ kind: 'actions', actions: [action] }) + '\n```',
      JSON.stringify({ kind: 'clarify', clarification: { question: '¿Tarea o cuestionario?', options: ['Tarea', 'Cuestionario'] } }),
    ]) {
      recordReplies(text)
      expect(await resolveMessage(input())).not.toBeNull()
    }
    recordReplies('No entendí la petición.')
    expect(await resolveMessage(input())).toBeNull()
  })
})

describe('when no provider supports the schema', () => {
  const realFetch = globalThis.fetch
  const savedKey = process.env.OPENROUTER_API_KEY
  beforeEach(() => { process.env.OPENROUTER_API_KEY = 'test-key-that-is-long-enough' })
  afterEach(() => {
    globalThis.fetch = realFetch
    if (savedKey === undefined) delete process.env.OPENROUTER_API_KEY
    else process.env.OPENROUTER_API_KEY = savedKey
  })

  test('callAI retries without it and the plain text reply still parses', async () => {
    const warn = spyOn(console, 'warn').mockImplementation(() => {})
    const unsupported = new Response(JSON.stringify({
      error: { message: 'No endpoints found that can handle the requested parameters.', code: 404, metadata: { failed_routing_step: 'Filter by Parameters' } },
    }), { status: 404 })
    const plain = new Response(JSON.stringify({ choices: [{ message: { content: '```json\n' + JSON.stringify({ kind: 'actions', actions: [action] }) + '\n```' } }], usage: { total_tokens: 9 } }))
    const responses = [unsupported, plain]
    const fetchMock = mock(async () => responses.shift()!)
    globalThis.fetch = fetchMock as unknown as typeof fetch
    const history = [{ role: 'user' as const, text: 'Hola' }, { role: 'assistant' as const, text: '¿Para qué clase?' }]
    expect(await resolveMessage(input({ history }))).toEqual({ kind: 'actions', actions: [action] })
    warn.mockRestore()
    const bodies = fetchMock.mock.calls.map(call => JSON.parse(String((call as unknown as [string, RequestInit])[1].body)))
    expect(bodies).toHaveLength(2)
    expect(bodies[0].response_format).toMatchObject({ type: 'json_schema', json_schema: { name: 'assistant_resolver', strict: true } })
    expect(bodies[1]).not.toHaveProperty('response_format')
    // The fallback keeps the conversation as real turns.
    expect(bodies[1].messages.map((m: { role: string }) => m.role)).toEqual(['system', 'user', 'assistant', 'user'])
  })
})
