import OpenAI from 'openai'

// OpenRouter is OpenAI-compatible — same SDK, different baseURL + key
let _client: OpenAI | null = null

function getClient(): OpenAI | null {
  const key = process.env.OPENROUTER_API_KEY ?? process.env.OPENAI_API_KEY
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
}

export interface AIResult {
  text: string
  tokensUsed: number
  fromCache: boolean
}

const PLACEHOLDER = `⚠️ Funcionalidad de IA no disponible — configura OPENROUTER_API_KEY en el archivo .env del servidor para activar las respuestas inteligentes.`

export async function callAI(opts: AICallOptions): Promise<AIResult> {
  const client = getClient()
  if (!client) {
    return { text: PLACEHOLDER, tokensUsed: 0, fromCache: false }
  }

  await acquireAISlot()
  try {
    const response = await client.chat.completions.create({
      model: opts.model ?? 'openai/gpt-4o-mini',
      max_tokens: opts.maxTokens ?? 600,
      temperature: opts.temperature ?? 0.3,
      messages: [
        { role: 'system', content: opts.systemPrompt },
        { role: 'user', content: opts.userMessage },
      ],
    })
    const text = response.choices[0]?.message?.content ?? ''
    const tokensUsed = response.usage?.total_tokens ?? 0
    return { text, tokensUsed, fromCache: false }
  } finally {
    releaseAISlot()
  }
}
