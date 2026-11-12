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

export interface AICallOptions {
  systemPrompt: string
  userMessage: string
  maxTokens?: number
  temperature?: number
  model?: string
  /** When set, the user message is sent as a multimodal content block (vision models). */
  image?: { base64: string; mediaType: string }
}

export interface AIResult {
  text: string
  tokensUsed: number
  fromCache: boolean
}

const PLACEHOLDER = `⚠️ Funcionalidad de IA no disponible — configura OPENROUTER_API_KEY en el archivo .env del servidor para activar las respuestas inteligentes.`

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

/**
 * The provider's error code and message, without anything else from the body:
 * moderation errors echo the flagged input back, which is student content.
 */
async function providerError(response: Response): Promise<{ code?: unknown; message?: string }> {
  try {
    const parsed = (await response.json()) as { error?: { code?: unknown; message?: unknown } }
    const message = typeof parsed?.error?.message === 'string' ? parsed.error.message.slice(0, 200) : undefined
    return { code: parsed?.error?.code, message }
  } catch {
    return {}
  }
}

async function postChatCompletion(key: string, body: { model: string } & Record<string, unknown>): Promise<ChatCompletion> {
  const model = body.model
  const started = performance.now()
  const elapsed = () => Math.round(performance.now() - started)
  for (let attempt = 0; ; attempt++) {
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
        signal: AbortSignal.timeout(AI_CALL_TIMEOUT_MS),
      })
    } catch (error) {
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
    log.error('ai.failed', { model, attempts: attempt + 1, ms: elapsed(), status: response.status, provider: await providerError(response) })
    throw new Error(`AI request failed with status ${response.status}`)
  }
}

export async function callAI(opts: AICallOptions): Promise<AIResult> {
  // Snapshot so the branch below stays narrowed across awaits.
  const handler = _handler

  if (handler) {
    // The stub goes through the semaphore too, so tests exercise the real
    // acquire/release path — a handler that throws must not leak a slot.
    await acquireAISlot()
    try {
      return await handler(opts)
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
    // When an image is provided, build a multimodal content block; otherwise plain text.
    const userContent = opts.image
      ? [
          { type: 'text', text: opts.userMessage },
          {
            type: 'image_url',
            image_url: { url: `data:${opts.image.mediaType};base64,${opts.image.base64}` },
          },
        ]
      : opts.userMessage

    const response = await postChatCompletion(key, {
      model: opts.model ?? 'openai/gpt-4o-mini',
      max_tokens: opts.maxTokens ?? 600,
      temperature: opts.temperature ?? 0.3,
      messages: [
        { role: 'system', content: opts.systemPrompt },
        { role: 'user', content: userContent },
      ],
    })
    const text = response.choices?.[0]?.message?.content ?? ''
    const tokensUsed = response.usage?.total_tokens ?? 0
    return { text, tokensUsed, fromCache: false }
  } finally {
    releaseAISlot()
  }
}
