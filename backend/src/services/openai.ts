import { AsyncLocalStorage } from 'node:async_hooks'
import { workSignal } from './workLease'
import { env } from '../utils/env'
import { log } from '../utils/logger'

// OpenRouter speaks the OpenAI chat completions API, so a plain fetch is all we need.
const CHAT_COMPLETIONS_URL = 'https://openrouter.ai/api/v1/chat/completions'

function apiKey(): string | null {
  const key = env('OPENROUTER_API_KEY') ?? env('OPENAI_API_KEY')
  return key && key.length >= 20 ? key : null
}

// Concurrency limiter — max 8 simultaneous OpenAI calls for 40 users
let activeAICalls = 0
const MAX_AI_CALLS = 8
const aiQueue: Array<() => void> = []

function acquireAISlot(): Promise<void> {
  return new Promise(resolve => {
    if (activeAICalls < MAX_AI_CALLS) {
      activeAICalls++
      resolve()
    } else {
      aiQueue.push(() => { activeAICalls++; resolve() })
    }
  })
}

function releaseAISlot() {
  activeAICalls--
  const next = aiQueue.shift()
  if (next) next()
}

/** One earlier turn of a conversation, replayed to the model as real history. */
export interface AIChatMessage {
  role: 'user' | 'assistant'
  content: string
}

/**
 * Strict JSON schema output. `name` must match `^[a-zA-Z0-9_-]{1,64}$`, and a
 * strict schema needs `additionalProperties: false` with every property listed
 * in `required`. Keep prompting for JSON and parsing it anyway: when no
 * provider for the model supports the schema, the call falls back to plain text.
 */
export interface AIResponseFormat {
  name: string
  schema: Record<string, unknown>
}

export interface AICallOptions {
  signal?: AbortSignal
  systemPrompt: string
  /** Earlier turns, oldest first. Sent between the system prompt and `userMessage`. */
  messages?: AIChatMessage[]
  /** Always the last message the model sees. */
  userMessage: string
  responseFormat?: AIResponseFormat
  maxTokens?: number
  temperature?: number
  model?: string
  /** When set, the user message is sent as a multimodal content block (vision models). */
  image?: { base64: string; mediaType: string }
  pdf?: { base64: string; filename: string }
}

export interface AIResult {
  text: string
  tokensUsed: number
  fromCache: boolean
}

/** The model for every call that doesn't name one: reading requests, answers, checks. Cheap and fast. */
export const defaultModel = () => env('AI_MODEL') || 'openai/gpt-4o-mini'

/**
 * The model that writes quizzes and tasks together with their answer keys. Tested on the same
 * 8-question linear systems quiz from the 2° book: gpt-4o-mini got 2 answers right, gpt-4.1-mini
 * 2 or 3, DeepSeek V3.1 4, Gemini 2.5 Flash 7, at about $0.006 a quiz against $0.0013.
 */
export const generationModel = () => env('AI_GENERATION_MODEL') || 'google/gemini-2.5-flash'

const PLACEHOLDER = `⚠️ Funcionalidad de IA no disponible — configura OPENROUTER_API_KEY en el archivo .env del servidor para activar las respuestas inteligentes.`

/** Receives the caller's options unchanged, `messages` and `responseFormat` included. */
export type AIHandler = (opts: AICallOptions) => Promise<AIResult>

let _handler: AIHandler | null = null

/**
 * Route every `callAI` through `fn` instead of the network.
 *
 * Test-only seam. Eight modules import `callAI` statically, so `mock.module`
 * would have to beat them to the import; an explicit setter sidesteps that
 * ordering problem entirely. Pass `null` to restore normal behaviour.
 */
export function setAIHandler(fn: AIHandler | null): void {
  _handler = fn
}

/** Clear the test handler and the concurrency gate. Test-only. */
export function __resetAIState(): void {
  _handler = null
  activeAICalls = 0
  aiQueue.length = 0
}

/** How many AI calls are in flight. Test-only: asserts the gate never leaks. */
export function __activeAICalls(): number {
  return activeAICalls
}

/**
 * Upstream call budget. A hung request otherwise holds one of the 8 slots
 * indefinitely, starving every other caller until the socket dies — which the
 * browser then reports as a bare "Load failed".
 */
const AI_CALL_TIMEOUT_MS = 45_000

/** Rate limits, timeouts and server errors are retried twice, the same as the OpenAI SDK's default. */
const MAX_RETRIES = 2
const RETRYABLE_STATUS = new Set([408, 409, 429, 500, 502, 503, 504])

interface ChatCompletion {
  choices?: Array<{ message?: { content?: string | null } }>
  usage?: { total_tokens?: number }
}

class AIRequestError extends Error {
  constructor(readonly status: number, readonly body: string) {
    super(`AI request failed with status ${status}`)
  }
}

/**
 * With `require_parameters`, OpenRouter answers 404 when no provider for the
 * model supports every parameter sent:
 * `{"error":{"message":"No endpoints found that can handle the requested parameters. ...",
 *   "code":404,"metadata":{"failed_routing_step":"Filter by Parameters",...}}}`
 * A 404 for an unknown model reads differently, so it is not retried.
 */
function noProviderSupportsParameters(error: unknown): boolean {
  return error instanceof AIRequestError
    && error.status === 404
    && /Filter by Parameters|can handle the requested parameters/i.test(error.body)
}

/**
 * The provider's error code and message, without anything else from the body:
 * moderation errors echo the flagged input back, which is student content.
 */
function providerError(body: string): { code?: unknown; message?: string } {
  try {
    const parsed = JSON.parse(body) as { error?: { code?: unknown; message?: unknown } }
    const message = typeof parsed?.error?.message === 'string' ? parsed.error.message.slice(0, 200) : undefined
    return { code: parsed?.error?.code, message }
  } catch {
    return {}
  }
}

async function postChatCompletion(key: string, body: Record<string, unknown>, signal?: AbortSignal): Promise<ChatCompletion> {
  const model = String(body.model)
  const started = performance.now()
  const elapsed = () => Math.round(performance.now() - started)
  for (let attempt = 0; ; attempt++) {
    signal?.throwIfAborted()
    let response: Response
    try {
      response = await fetch(CHAT_COMPLETIONS_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': 'https://arcadia.edu.mx',
          'X-Title': 'ArcadIA',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.any([AbortSignal.timeout(AI_CALL_TIMEOUT_MS), ...(signal ? [signal] : [])]),
      })
    } catch (error) {
      // A caller cancelling is not a failure: let it propagate unlogged.
      signal?.throwIfAborted()
      // Network failure or our 45s timeout (TimeoutError).
      const reason = error instanceof Error ? error.name : 'Unknown'
      if (attempt < MAX_RETRIES) {
        log.warn('ai.retry', { model, attempt: attempt + 1, reason })
        await Bun.sleep(500 * 2 ** attempt)
        continue
      }
      log.error('ai.failed', { model, attempts: attempt + 1, ms: elapsed(), reason, error })
      throw error
    }
    if (response.ok) {
      const completion = (await response.json()) as ChatCompletion
      log.debug('ai.call', { model, attempts: attempt + 1, ms: elapsed(), tokens: completion.usage?.total_tokens })
      return completion
    }
    if (attempt < MAX_RETRIES && RETRYABLE_STATUS.has(response.status)) {
      log.warn('ai.retry', { model, attempt: attempt + 1, status: response.status })
      await Bun.sleep(500 * 2 ** attempt)
      continue
    }
    const failure = new AIRequestError(response.status, await response.text().catch(() => ''))
    // The structured-output fallback handles this one and logs it as ai.schema_unsupported.
    if (!noProviderSupportsParameters(failure)) {
      log.error('ai.failed', { model, attempts: attempt + 1, ms: elapsed(), status: response.status, provider: providerError(failure.body) })
    }
    throw failure
  }
}

/**
 * Ask for strict JSON schema output, and only from providers that honour it.
 * If none can, send the plain request once more and let the caller's own
 * prompt-and-parse handle the reply.
 */
async function postStructuredChatCompletion(
  key: string,
  body: Record<string, unknown>,
  format: AIResponseFormat,
  signal?: AbortSignal,
): Promise<ChatCompletion> {
  try {
    return await postChatCompletion(key, {
      ...body,
      response_format: { type: 'json_schema', json_schema: { name: format.name, strict: true, schema: format.schema } },
      provider: { require_parameters: true },
    }, signal)
  } catch (error) {
    if (!noProviderSupportsParameters(error)) throw error
    log.warn('ai.schema_unsupported', { model: String(body.model), schema: format.name })
    return postChatCompletion(key, body, signal)
  }
}

async function requestAI(opts: AICallOptions): Promise<AIResult> {
  const signals = [opts.signal, workSignal()].filter((s): s is AbortSignal => !!s)
  const signal = signals.length ? AbortSignal.any(signals) : undefined
  signal?.throwIfAborted()
  // Snapshot so the branch below stays narrowed across awaits.
  const handler = _handler

  if (handler) {
    // The stub goes through the semaphore too, so tests exercise the real
    // acquire/release path — a handler that throws must not leak a slot.
    await acquireAISlot()
    try {
      signal?.throwIfAborted()
      const result = await handler(opts)
      signal?.throwIfAborted()
      return result
    } finally {
      releaseAISlot()
    }
  }

  const key = apiKey()
  if (!key) {
    return { text: PLACEHOLDER, tokensUsed: 0, fromCache: false }
  }

  await acquireAISlot()
  try {
    signal?.throwIfAborted()
    // When an image is provided, build a multimodal content block; otherwise plain text.
    const userContent = opts.pdf
      ? [{ type: 'text', text: opts.userMessage }, { type: 'file', file: { filename: opts.pdf.filename, file_data: `data:application/pdf;base64,${opts.pdf.base64}` } }]
      : opts.image
      ? [
          { type: 'text', text: opts.userMessage },
          {
            type: 'image_url',
            image_url: { url: `data:${opts.image.mediaType};base64,${opts.image.base64}` },
          },
        ]
      : opts.userMessage

    const body = {
      ...(opts.pdf ? { plugins: [{ id: 'file-parser', pdf: { engine: 'mistral-ocr' } }] } : {}),
      model: opts.model ?? defaultModel(),
      max_tokens: opts.maxTokens ?? 600,
      temperature: opts.temperature ?? 0.3,
      messages: [
        { role: 'system', content: opts.systemPrompt },
        // Copy only role and content so stray fields on stored rows never reach the API.
        ...(opts.messages ?? []).map(({ role, content }) => ({ role, content })),
        { role: 'user', content: userContent },
      ],
    }
    const response = opts.responseFormat
      ? await postStructuredChatCompletion(key, body, opts.responseFormat, signal)
      : await postChatCompletion(key, body, signal)
    const text = response.choices?.[0]?.message?.content ?? ''
    const tokensUsed = response.usage?.total_tokens ?? 0
    return { text, tokensUsed, fromCache: false }
  } finally {
    releaseAISlot()
  }
}

/** Token and call counts for a piece of work, filled in by every callAI inside withAIMeter. */
export interface AIUsage { tokens: number; calls: number }
const meter = new AsyncLocalStorage<AIUsage>()

/**
 * Runs `task` and adds the tokens of every callAI inside it to `usage`. The caller owns
 * `usage`, so the count survives a task that throws after spending tokens.
 */
export function withAIMeter<T>(usage: AIUsage, task: () => Promise<T>): Promise<T> {
  return meter.run(usage, task)
}

export async function callAI(opts: AICallOptions): Promise<AIResult> {
  const result = await requestAI(opts)
  const usage = meter.getStore()
  if (usage) {
    usage.calls += 1
    usage.tokens += result.tokensUsed
  }
  return result
}
