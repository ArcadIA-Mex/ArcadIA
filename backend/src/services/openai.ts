import OpenAI from 'openai'
import { env } from '../utils/env'

// OpenRouter is OpenAI-compatible — same SDK, different baseURL + key
let _client: OpenAI | null = null

function getClient(): OpenAI | null {
  const key = env('OPENROUTER_API_KEY') ?? env('OPENAI_API_KEY')
  if (!key || key.length < 20) return null
  if (!_client) {
    _client = new OpenAI({
      apiKey: key,
      baseURL: 'https://openrouter.ai/api/v1',
      defaultHeaders: {
        'HTTP-Referer': 'https://arcadia.edu.mx',
        'X-Title': 'ArcadIA',
      },
    })
  }
  return _client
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

/** Drop the memoized client and clear the concurrency gate. Test-only. */
export function __resetAIState(): void {
  _handler = null
  _client = null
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

  const client = getClient()
  if (!client) {
    return { text: PLACEHOLDER, tokensUsed: 0, fromCache: false }
  }

  await acquireAISlot()
  try {
    // When an image is provided, build a multimodal content block; otherwise plain text.
    const userContent = opts.image
      ? [
          { type: 'text' as const, text: opts.userMessage },
          {
            type: 'image_url' as const,
            image_url: { url: `data:${opts.image.mediaType};base64,${opts.image.base64}` },
          },
        ]
      : opts.userMessage

    const response = await client.chat.completions.create(
      {
        model: opts.model ?? 'openai/gpt-4o-mini',
        max_tokens: opts.maxTokens ?? 600,
        temperature: opts.temperature ?? 0.3,
        messages: [
          { role: 'system', content: opts.systemPrompt },
          { role: 'user', content: userContent as any },
        ],
      },
      { timeout: AI_CALL_TIMEOUT_MS },
    )
    const text = response.choices[0]?.message?.content ?? ''
    const tokensUsed = response.usage?.total_tokens ?? 0
    return { text, tokensUsed, fromCache: false }
  } finally {
    releaseAISlot()
  }
}
