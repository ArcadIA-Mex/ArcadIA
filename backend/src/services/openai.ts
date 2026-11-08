import { AsyncLocalStorage } from 'node:async_hooks'
import { workSignal } from './workLease'
import { env } from '../utils/env'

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
  signal?: AbortSignal
  systemPrompt: string
  userMessage: string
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

async function postChatCompletion(key: string, body: unknown, signal?: AbortSignal): Promise<ChatCompletion> {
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
      signal?.throwIfAborted()
      if (attempt < MAX_RETRIES) { await Bun.sleep(500 * 2 ** attempt); continue }
      throw error
    }
    if (response.ok) return (await response.json()) as ChatCompletion
    if (attempt < MAX_RETRIES && RETRYABLE_STATUS.has(response.status)) { await Bun.sleep(500 * 2 ** attempt); continue }
    throw new Error(`AI request failed with status ${response.status}`)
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

    const response = await postChatCompletion(key, {
      ...(opts.pdf ? { plugins: [{ id: 'file-parser', pdf: { engine: 'mistral-ocr' } }] } : {}),
      model: opts.model ?? 'openai/gpt-4o-mini',
      max_tokens: opts.maxTokens ?? 600,
      temperature: opts.temperature ?? 0.3,
      messages: [
        { role: 'system', content: opts.systemPrompt },
        { role: 'user', content: userContent },
      ],
    }, signal)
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
