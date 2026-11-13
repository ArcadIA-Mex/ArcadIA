import { createHash } from 'crypto'
import { callAI } from './openai'
import { errorName, log } from '../utils/logger'

// Accent map for normalization
const ACCENT_MAP: Record<string, string> = {
  á: 'a', é: 'e', í: 'i', ó: 'o', ú: 'u',
  Á: 'a', É: 'e', Í: 'i', Ó: 'o', Ú: 'u',
  ü: 'u', Ü: 'u', ñ: 'n', Ñ: 'n',
}

export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[áéíóúÁÉÍÓÚüÜñÑ]/g, c => ACCENT_MAP[c] ?? c)
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// In-memory cache: normalized query hash → expanded terms, expires after 10 min
interface CacheEntry { terms: string[]; expiresAt: number }
const cache = new Map<string, CacheEntry>()
const CACHE_TTL_MS = 10 * 60 * 1000

function getCached(key: string): string[] | null {
  const entry = cache.get(key)
  if (!entry) return null
  if (Date.now() > entry.expiresAt) { cache.delete(key); return null }
  return entry.terms
}

function setCached(key: string, terms: string[]) {
  cache.set(key, { terms, expiresAt: Date.now() + CACHE_TTL_MS })
  // Evict oldest entries if cache grows large
  if (cache.size > 500) {
    const firstKey = cache.keys().next().value
    if (firstKey) cache.delete(firstKey)
  }
}

// Determine if the query likely has typos or is very short (needs AI expansion)
function needsExpansion(query: string): boolean {
  const words = query.trim().split(/\s+/)
  return words.length <= 4
}

export async function expandQuery(rawQuery: string): Promise<string[]> {
  const normalized = normalizeText(rawQuery)
  const words = normalized.split(' ').filter(w => w.length > 1)
  if (words.length === 0) return []

  const cacheKey = createHash('md5').update(normalized).digest('hex')
  const cached = getCached(cacheKey)
  if (cached) return cached

  // Always include normalized original words as baseline
  const baseTerms = words.filter(w => w.length > 2)

  if (!needsExpansion(rawQuery)) {
    // Long enough query — just return normalized terms, no AI needed
    setCached(cacheKey, baseTerms)
    return baseTerms
  }

  // Short or potentially typo-laden query — use AI to correct + expand
  try {
    const result = await callAI({
      systemPrompt: `Eres un corrector ortográfico y expansor de consultas para un sistema educativo mexicano de secundaria (grados 6-8).
El usuario escribe búsquedas cortas con posibles errores ortográficos en español.

Tu tarea:
1. Corrige los errores ortográficos
2. Identifica el concepto educativo principal
3. Devuelve entre 3 y 6 palabras clave en español relacionadas con el tema (sustantivos o conceptos, sin artículos ni preposiciones)

Responde SOLO con las palabras separadas por comas, sin explicación, sin puntuación extra.
Ejemplo entrada: "fotosistsis cloroplsto"
Ejemplo salida: fotosíntesis,cloroplasto,clorofila,planta,energía

Si la consulta no tiene sentido educativo, devuelve las palabras más cercanas posibles.`,
      userMessage: rawQuery.slice(0, 100),
      maxTokens: 60,
      temperature: 0.1,
    })

    const aiTerms = result.text
      .split(',')
      .map(t => t.trim().toLowerCase().replace(/[^a-záéíóúüñ]/gi, '').trim())
      .filter(t => t.length > 2)

    // Merge: AI-corrected terms first, then original normalized words as fallback
    const merged = [...new Set([...aiTerms, ...baseTerms])]
    setCached(cacheKey, merged)
    return merged
  } catch (err) {
    // AI unavailable — fall back to normalized base terms
    log.warn('search.expand_fallback', { kind: 'query', errorClass: errorName(err) })
    setCached(cacheKey, baseTerms)
    return baseTerms
  }
}

// Distinctive English function words that essentially never appear in a
// Spanish query, used only to decide whether raw input words are safe to
// merge back in as a same-language fallback (see below) — not a general
// language detector, just enough to catch "this query is English."
const ENGLISH_MARKER_WORDS = /\b(the|how|what|does|is|are|and|of|in|to|was|were)\b/

/** Same "is this English" signal as expandQuizTopic's internal check, exposed for callers that need to decide whether to translate the full message (not just search keywords). */
export function looksEnglish(text: string): boolean {
  return ENGLISH_MARKER_WORDS.test(normalizeText(text))
}

/**
 * Full-sentence translation, distinct from expandQuizTopic's keyword
 * extraction. The explain/summary agents' system prompt already instructs
 * "always respond in Spanish," but a model given an English *user message*
 * alongside that instruction consistently produced the "no encontré
 * información" refusal even when the retrieved Spanish context directly
 * answered the question (confirmed: identical context, only the message
 * language changed, changed the outcome every time). Translating the
 * message itself — not just adding another instruction — sidesteps that
 * behavior instead of trying to prompt around it.
 */
export async function translateToSpanish(text: string): Promise<string> {
  try {
    const result = await callAI({
      systemPrompt: 'Traduce el siguiente mensaje al español de forma natural y fiel, sin agregar ni quitar información. Responde SOLO con la traducción, sin comillas ni explicación.',
      userMessage: text.slice(0, 500),
      maxTokens: 300,
      temperature: 0.1,
    })
    const translated = result.text.trim()
    return translated.length > 0 ? translated : text
  } catch (err) {
    // The agent then answers the untranslated message, which often yields a "no encontré" refusal.
    log.warn('search.expand_fallback', { kind: 'translate', errorClass: errorName(err) })
    return text
  }
}

/** Translate / expand teacher quiz topics (incl. English) → Spanish book keywords. */
export async function expandQuizTopic(rawQuery: string): Promise<string[]> {
  const normalized = normalizeText(rawQuery)
  const words = normalized.split(' ').filter((w) => w.length > 1)
  if (words.length === 0) return []

  const cacheKey = 'quiz:' + createHash('md5').update(normalized).digest('hex')
  const cached = getCached(cacheKey)
  if (cached) return cached

  const baseTerms = words.filter((w) => w.length > 2)

  try {
    const result = await callAI({
      systemPrompt: `Eres un asistente para maestros de secundaria en México que generan quizzes desde libros SEP en español.

El maestro escribe un tema (puede estar en inglés o español, con errores).

Tu tarea:
1. Si está en inglés, tradúcelo al término que usaría el libro en español (ej. "reading comprehension" → comprensión, lectora, lectura).
2. Devuelve 4 a 8 palabras clave en español que aparecerían en el texto o índice del libro.
3. Sin artículos ni frases completas; solo sustantivos o conceptos separados por comas.

Responde SOLO con palabras separadas por comas.`,
      userMessage: rawQuery.slice(0, 120),
      maxTokens: 80,
      temperature: 0.15,
    })

    const aiTerms = result.text
      .split(',')
      .map((t) => normalizeText(t.trim()))
      .filter((t) => t.length > 2)

    // baseTerms is a same-language safety net (catches an AI expansion that
    // came back too narrow or slightly off for typo-laden Spanish input) —
    // genuinely useful there, since the corrected and original words share
    // a language and often overlap. But for an English query it does the
    // opposite: even after a correct translation, the original English
    // words (content words like "alliance"/"war", not just "how"/"the")
    // rode along in the merge and diluted ranking with terms that can never
    // match Spanish book content — which is what broke retrieval for full
    // English questions. Only skip the merge in that specific case.
    const isEnglishQuery = ENGLISH_MARKER_WORDS.test(normalized)
    const merged = aiTerms.length === 0
      ? [...new Set(baseTerms)]
      : isEnglishQuery
        ? [...new Set(aiTerms)]
        : [...new Set([...aiTerms, ...baseTerms])]
    setCached(cacheKey, merged)
    return merged
  } catch (err) {
    log.warn('search.expand_fallback', { kind: 'quiz_topic', errorClass: errorName(err) })
    setCached(cacheKey, baseTerms)
    return baseTerms
  }
}
