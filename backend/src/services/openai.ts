import { AsyncLocalStorage } from 'node:async_hooks'
import { workSignal } from './workLease'
import { env } from '../utils/env'
import { errorName, log } from '../utils/logger'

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
  /** Lets the model search the web through OpenRouter's web search tool. See `WebSearchOptions`. */
  webSearch?: WebSearchOptions
}

/**
 * OpenRouter's `openrouter:web_search` tool. Checked against the staging key with gpt-4o-mini and
 * engine exa: up to 193 `allowed_domains` were accepted and every citation stayed inside the list.
 */
export interface WebSearchOptions {
  /** Only these sites (and their subdomains) are searched. */
  allowedDomains?: string[]
  /** These sites are never searched. */
  excludedDomains?: string[]
  /** For logs only: which tier of the answer flow is searching. */
  scope: 'library' | 'external'
}

/** A web page the model cited, taken from the response's `url_citation` annotations, never from its text. */
export interface WebCitation {
  url: string
  title: string
}

export interface AIResult {
  text: string
  tokensUsed: number
  fromCache: boolean
  /** Pages cited by a web search call. Absent when the call didn't search. */
  citations?: WebCitation[]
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
  choices?: Array<{ message?: { content?: string | null; annotations?: Array<{ type?: string; url_citation?: { url?: unknown; title?: unknown } }> } }>
  usage?: { total_tokens?: number }
}

/** OpenRouter's web search engines: auto, native, exa, firecrawl, parallel, perplexity. */
export const webSearchEngine = () => env('WEB_SEARCH_ENGINE') || 'exa'

/** Results per web search, 1 to 10. Each result is read by the model, so fewer keep answers cheap. */
export function webSearchMaxResults(): number {
  const value = Number(env('WEB_SEARCH_MAX_RESULTS'))
  return Number.isInteger(value) && value >= 1 && value <= 10 ? value : 5
}

/** Country searches are localized to (ISO code). `none` turns localization off. */
const webSearchCountry = () => (env('WEB_SEARCH_COUNTRY') || 'MX').toUpperCase()

function webSearchTool(options: WebSearchOptions, withLocation: boolean) {
  const country = webSearchCountry()
  return [{
    type: 'openrouter:web_search',
    parameters: {
      engine: webSearchEngine(),
      max_results: webSearchMaxResults(),
      ...(options.allowedDomains?.length ? { allowed_domains: options.allowedDomains } : {}),
      ...(options.excludedDomains?.length ? { excluded_domains: options.excludedDomains } : {}),
      ...(withLocation && country !== 'NONE' ? { user_location: { type: 'approximate', country } } : {}),
    },
  }]
}

/** The cited pages, once each, in the order cited. Only http(s) links count. */
function citationsOf(completion: ChatCompletion): WebCitation[] {
  const seen = new Set<string>()
  const out: WebCitation[] = []
  for (const annotation of completion.choices?.[0]?.message?.annotations ?? []) {
    const url = annotation?.url_citation?.url
    if (annotation?.type !== 'url_citation' || typeof url !== 'string' || !/^https?:\/\//i.test(url) || seen.has(url)) continue
    seen.add(url)
    const title = annotation.url_citation?.title
    out.push({ url, title: typeof title === 'string' ? title.trim().slice(0, 200) : '' })
  }
  return out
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
      const errorClass = errorName(error)
      if (attempt < MAX_RETRIES) {
        log.warn('ai.retry', { model, attempt: attempt + 1, errorClass })
        await Bun.sleep(500 * 2 ** attempt)
        continue
      }
      log.error('ai.failed', { model, attempts: attempt + 1, ms: elapsed(), errorClass, error })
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
    const post = (request: Record<string, unknown>) => opts.responseFormat
      ? postStructuredChatCompletion(key, request, opts.responseFormat, signal)
      : postChatCompletion(key, request, signal)
    let response: ChatCompletion
    if (opts.webSearch) {
      try {
        response = await post({ ...body, tools: webSearchTool(opts.webSearch, true) })
      } catch (error) {
        // The location is the one search parameter not yet checked against OpenRouter. If a
        // search is refused as a bad request, try once without it rather than lose the answer.
        // Only a refusal that names the location: any other bad request would just fail twice.
        if (!(error instanceof AIRequestError) || error.status !== 400 || webSearchCountry() === 'NONE' || !/location/i.test(error.body)) throw error
        log.warn('web_search.location_rejected', { scope: opts.webSearch.scope, provider: providerError(error.body) })
        response = await post({ ...body, tools: webSearchTool(opts.webSearch, false) })
      }
    } else {
      response = await post(body)
    }
    const text = response.choices?.[0]?.message?.content ?? ''
    const tokensUsed = response.usage?.total_tokens ?? 0
    return { text, tokensUsed, fromCache: false, ...(opts.webSearch ? { citations: citationsOf(response) } : {}) }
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
  const started = performance.now()
  const result = await requestAI(opts)
  if (opts.webSearch) {
    // Counts only: never the question, the answer or the cited links.
    const fields = {
      scope: opts.webSearch.scope,
      engine: webSearchEngine(),
      allowedDomains: opts.webSearch.allowedDomains?.length ?? 0,
      excludedDomains: opts.webSearch.excludedDomains?.length ?? 0,
      citations: result.citations?.length ?? 0,
      tokens: result.tokensUsed,
      ms: Math.round(performance.now() - started),
    }
    log.info('web_search.call', fields)
    // The model may answer without searching; the answer flow treats that as not found.
    if (!fields.citations) log.warn('web_search.no_citations', { scope: fields.scope, engine: fields.engine })
  }
  const usage = meter.getStore()
  if (usage) {
    usage.calls += 1
    usage.tokens += result.tokensUsed
  }
  return result
}
