import type { RagChunk } from '../rag'
import { looksEnglish, normalizeText, translateToSpanish } from '../queryExpander'
import { log } from '../../utils/logger'

/** Subjects whose answers need formula formatting ($$…$$) and scientific notation. */
const STEM_SUBJECTS = /matemat|matemát|quimica|química|fisica|física|biolog|calculo|cálculo|algebra|álgebra|trigon|estadist|ecolog|pensamiento cient/i

export function isStemSubject(subject?: string | null): boolean {
  return STEM_SUBJECTS.test(subject ?? '')
}

const PREPA_SEMESTER: Record<number, string> = {
  10: 'Cuarto semestre de preparatoria',
  11: 'Quinto semestre de preparatoria',
  12: 'Sexto semestre de preparatoria',
}

/** How the agents name the student's level in their prompts, e.g. "2° grado de secundaria". */
export function gradeLabelFor(grade: number): string {
  return grade >= 10 ? PREPA_SEMESTER[grade] ?? 'preparatoria' : `${grade}° grado de secundaria`
}

/**
 * The model answers in Spanish more reliably when the student's message is Spanish too: with an
 * English message it often refused even when the retrieved Spanish context had the answer.
 */
export async function inSpanish(message: string): Promise<string> {
  return looksEnglish(message) ? translateToSpanish(message) : message
}

/** How the agent prompts name the answer language, and their fixed "not found" replies in each. */
export const AGENT_LANGUAGE = {
  es: { always: 'Responde SIEMPRE en español, sin excepción', name: 'español', notFound: 'No encontré información sobre este tema en los libros disponibles para tu grado.', notEnough: 'No encontré suficiente información sobre este tema en los libros disponibles.' },
  en: { always: 'Responde SIEMPRE en inglés, sin excepción: el estudiante preguntó en inglés. Traduce lo que dicen los extractos del libro, que están en español', name: 'inglés', notFound: "I couldn't find information about this topic in the books available for your grade.", notEnough: "I couldn't find enough information about this topic in the books available." },
} as const

/** The book, subject and page of the top passages, shown under an answer. */
export function citations(chunks: RagChunk[], count = 3) {
  return chunks.slice(0, count).map(c => ({ libro: c.bookTitle, materia: c.subject, pagina: c.pageApprox }))
}

/**
 * Appended to an answer prompt when the caller needs to know whether the text actually answered
 * the question (the student answer flow falls through to the library and the web when it didn't).
 * Two closing lines, no extra AI call: a quote the code checks against the passages, then a
 * self-reported confidence. The quote is what makes it trustworthy: the model can rate its own
 * answer 100, but it can't fake a sentence that must appear in the passages.
 */
export const CONFIDENCE_RULE = `ÚLTIMA LÍNEA OBLIGATORIA: termina con una línea aparte exactamente así: "CONFIANZA: N", donde N es un número de 0 a 100 que indica qué tanto los extractos proporcionados responden la pregunta. Usa 0 si no la responden o si dijiste que no encontraste información.`
export const GROUNDING_RULE = `PENÚLTIMA LÍNEA OBLIGATORIA: justo antes de la línea CONFIANZA, escribe una línea aparte "CITA: " seguida de una oración completa (al menos 8 palabras) copiada palabra por palabra de los extractos que respalda tu respuesta, en el idioma original de los extractos aunque respondas en otro idioma. No la traduzcas, no la cambies ni la resumas. Si los extractos no responden la pregunta, escribe "CITA: ninguna" y usa CONFIANZA: 0.`
/**
 * How sensitive topics are answered, from the scope policy agreed with the project owner. Added to
 * every student answer prompt (textbook, section, library, web).
 */
export const ANSWER_CARE_RULE = `CÓMO RESPONDER TEMAS SENSIBLES:
- Si la pregunta es sobre los sentimientos o el bienestar del propio estudiante, da orientación general apropiada para su edad y sugiérele hablar con un adulto de confianza o con su orientador.
- Sobre sexualidad, drogas, alcohol o vapeo: información científica enfocada en la salud y la prevención. Nunca expliques cómo conseguir o consumir algo, y nada explícito.
- Sobre noticias, política, religión o temas debatidos: sé neutral y descriptivo, presenta los principales puntos de vista con justicia y nunca le digas al estudiante qué creer.`
export const ANSWER_CARE_RULE_EN = `How to answer sensitive topics:
- If the question is about the student's own feelings or well-being, give general, age-appropriate guidance and suggest talking with a trusted adult or the school counselor.
- On sexuality, drugs, alcohol or vaping: scientific information focused on health and prevention. Never explain how to obtain or use anything, and nothing explicit.
- On news, politics, religion or debated issues: be neutral and descriptive, present the main viewpoints fairly, and never tell the student what to believe.`

/** The closing-line rules in English, for prompts written in English (the parser reads QUOTE and CONFIDENCE too). */
export const GROUNDING_RULE_EN = `REQUIRED SECOND-TO-LAST LINE: just before the CONFIDENCE line, write a separate line "QUOTE: " followed by one complete sentence (at least 8 words) copied word for word from the textbook context that supports your answer, in the context's original language even if you answer in another. Don't translate, change or summarize it. If the context doesn't answer the question, write "QUOTE: none" and use CONFIDENCE: 0.`
export const CONFIDENCE_RULE_EN = `REQUIRED LAST LINE: end with a separate line exactly like this: "CONFIDENCE: N", where N is a number from 0 to 100 for how well the textbook context answers the question. Use 0 if it doesn't, or if you said you couldn't find it.`

/** Both closing lines, in the order the model should write them. */
export const ANSWER_CHECK_RULE = `${ANSWER_CARE_RULE}\n${GROUNDING_RULE}\n${CONFIDENCE_RULE}`

// Both closing lines only count at the start of a line: unanchored, an answer ending "…un nivel de
// confianza: 95%." lost its last words and got a confidence it never reported.
const CONFIDENCE_LINE = /(?:^|\n)[ \t>*_]*(?:CONFIANZA|CONFIDENCE)[ \t*_]*:[ \t*_]*(\d{1,3})(?:[ \t]*%)?[ \t*_.]*\s*$/i
// Unanchored, "…la forma explícita: y = mx + b" read as a CITA line and cut the answer mid-word.
const QUOTE_LINE = /(?:^|\n)[ \t>*_]*(?:CITA|QUOTE)[ \t*_]*:[ \t*_]*(.*?)[ \t*_]*\s*$/i

/**
 * Splits the CONFIANZA line off an answer. The confidence is null when the model left it out,
 * which callers treat like 0: an answer that doesn't say it is grounded isn't trusted as found.
 */
export function splitConfidence(text: string): { text: string; confidence: number | null } {
  const match = CONFIDENCE_LINE.exec(text)
  if (!match) return { text: text.trim(), confidence: null }
  return { text: text.slice(0, match.index).trim(), confidence: Math.min(100, Number(match[1])) }
}

/**
 * Splits both closing lines (CITA and CONFIANZA, in either order) off an answer.
 * `quote` is null when the line is missing, and '' when the model said there is none.
 */
export function splitAnswerChecks(text: string): { text: string; confidence: number | null; quote: string | null } {
  let rest = text
  let confidence: number | null = null
  let quote: string | null = null
  for (let i = 0; i < 2; i++) {
    const c: RegExpExecArray | null = confidence === null ? CONFIDENCE_LINE.exec(rest) : null
    if (c) { confidence = Math.min(100, Number(c[1])); rest = rest.slice(0, c.index); continue }
    const q: RegExpExecArray | null = quote === null ? QUOTE_LINE.exec(rest) : null
    if (q) {
      const said: string = q[1]!.trim().replace(/^["“«']+|["”»']+$/g, '').trim()
      quote = /^(ninguna|none|n\/a)\.?$/i.test(said) ? '' : said
      rest = rest.slice(0, q.index)
      continue
    }
    break
  }
  return { text: rest.trim(), confidence, quote }
}

/** Consecutive words a quote must share with the passages to count as copied from them. */
const QUOTE_RUN = 5

/** Math symbols a short quote (a formula) keeps, which normalizeText would strip. */
const MATH_SYMBOL = /[=+\-*/^<>≤≥×÷√%²³]/
/** A quote's letters, digits and math symbols only: no spaces, case, accents or other punctuation. */
const compact = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}=+\-*/^<>≤≥×÷√%²³]/gu, '')
/** How long a short quote must be, compacted, to count: shorter ones ("es un") are in any text. */
const SHORT_QUOTE_MIN = { formula: 6, text: 12 }
/** The passages' sentences, compacted, for a short text quote that must be one of them whole. */
const sentencesOf = (text: string) => new Set(text.split(/[.!?;:\n]+/).map(compact).filter(Boolean))

/**
 * True when the quote was copied from the passages: some run of five consecutive words (ignoring
 * case, accents and punctuation) appears in them. Loose enough for small copying slips, strict
 * enough that an explanation written from the model's own knowledge doesn't pass.
 * A quote under five words used to fail always, so a math answer the book did give became "not in
 * your textbooks". Now a formula ("y = mx + b") counts when it appears in the passages, symbols
 * included, and a short sentence ("La pendiente es m.") when it is one of their sentences whole. A
 * fragment like "las plantas transforman" still fails: any text has one.
 */
export function quoteInPassages(quote: string, passages: string): boolean {
  const words = normalizeText(quote).split(' ').filter(Boolean)
  if (words.length < QUOTE_RUN) {
    const short = compact(quote)
    const formula = MATH_SYMBOL.test(short)
    if (short.length < (formula ? SHORT_QUOTE_MIN.formula : SHORT_QUOTE_MIN.text)) return false
    const found = formula ? compact(passages).includes(short) : sentencesOf(passages).has(short)
    // Its length and kind only, never the quote.
    if (found) log.info('answer.quote_matched_short', { chars: short.length, formula })
    return found
  }
  const haystack = ` ${normalizeText(passages)} `
  for (let i = 0; i + QUOTE_RUN <= words.length; i++) {
    if (haystack.includes(` ${words.slice(i, i + QUOTE_RUN).join(' ')} `)) return true
  }
  return false
}

/**
 * An answer with its closing lines split off and its quote checked against the passages it was
 * given: what every textbook step needs, in one place so the rules can't drift between copies.
 */
export function checkedAnswer(text: string, passages: string): { text: string; confidence: number | null; quote: string | null; quoteFound: boolean | null } {
  const answer = splitAnswerChecks(text)
  return { ...answer, quoteFound: quoteCheck(answer.quote, passages) }
}

/**
 * What an agent returns in the student answer flow when retrieval found no passages. That verdict
 * is always not_found, so the model isn't called: it cost a full answer call (and a translation)
 * before the web search on every question the books don't cover. `answer.sourced` logs it as
 * `textbookPassages: 0`.
 */
export function noPassagesAnswer() {
  return { respuesta: '', confidence: 0 as number | null, passages: 0, quoteFound: false as boolean | null, fuentes: [] as ReturnType<typeof citations>, tokensUsed: 0 }
}

/** null: the model gave no CITA line. false: it quoted nothing, or something not in the passages. */
export function quoteCheck(quote: string | null, passages: string): boolean | null {
  if (quote === null) return null
  return quote !== '' && quoteInPassages(quote, passages)
}

/** The agents' fixed reply when the textbooks have nothing on the question, in either language. */
const NOT_FOUND = /no encontr[ée] (?:suficiente )?informaci[óo]n|couldn'?t find (?:enough )?information/i

/** What a refusal says lacks the answer: the text itself, in English or Spanish. */
const SOURCE_EN = "(?:text|texts|textbook|textbooks|book|books|section|sections|context|passages?|excerpts?|extracts?|pages?|material)"
const SOURCE_ES = "(?:texto|textos|libro|libros|secci[oó]n|secciones|contexto|extractos?|fragmentos?|p[aá]ginas?|material)"
const THE_SOURCE_EN = `(?:the|this|that|these|your)\\s+(?:(?:provided|selected|given|current)\\s+)?${SOURCE_EN}(?:\\s+(?:provided|selected|given|here|above))?`
const THE_SOURCE_ES = `(?:el|la|los|las|este|esta|estos|estas|tu|tus)\\s+${SOURCE_ES}(?:\\s+(?:de\\s+texto|seleccionad[oa]s?|proporcionad[oa]s?|disponibles?|actual))?`
const NOT = "(?:doesn['’]?t|does not|don['’]?t|do not)"

/**
 * A refusal in other words, from the section or teacher prompts ("If it isn't enough, say so"):
 * "The textbook doesn't cover this", "La sección no explica…". Only the first sentence is read, so
 * an answer that mentions a limit later on ("…, but it doesn't include decimals") still counts.
 * The text has to be what lacks it, or the model has to say it couldn't find it: any negation
 * counted before, so "Prokaryotic cells do not contain a nucleus." was a refusal.
 */
const REFUSAL_OPENING = new RegExp([
  `\\b${THE_SOURCE_EN}\\s+${NOT}\\s+(?:cover|include|contain|mention|explain|answer|address|discuss|say|provide|have)\\b`,
  `\\bnot\\s+(?:covered|included|mentioned|found|explained|discussed|addressed)\\s+in\\s+${THE_SOURCE_EN}`,
  "\\b(?:I|we)\\s+(?:couldn['’]?t|could not|can['’]?t|cannot|was unable to|am unable to|were unable to)\\s+find\\b",
  `\\b${THE_SOURCE_ES}\\s+no\\s+(?:cubren?|incluyen?|mencionan?|explican?|responden?|contienen?|abordan?|hablan?|dicen?|tratan?|tienen?)\\b`,
  `\\bno\\s+(?:se\\s+(?:menciona|explica|incluye|encuentra|aborda|habla|trata)|viene|aparece|est[aá])(?![a-zñáéíóúü])[^.!?\\n]{0,40}?\\ben\\s+${THE_SOURCE_ES}`,
  // Only as the very first words: "No se encuentra en estado libre…" is an answer, not a refusal.
  "^\\s*no\\s+se\\s+(?:menciona|explica|aborda|habla)\\b",
  "\\bno\\s+(?:pude|puedo|logr[eé]|he\\s+podido)\\s+encontrar\\b",
].join('|'), 'i')

/** The answer's first sentence, where a refusal says so. */
const openingOf = (text: string) => (/^[^.!?\n]{0,220}[.!?\n]?/.exec(text.trim())?.[0] ?? '')

/**
 * Whether a textbook answer counts as found:
 * - `found`: passages were retrieved, the model quoted a sentence that really is in them, reported
 *   a confidence above 0, and the answer isn't the agents' "no encontré información" reply.
 * - `not_found`: no passages, an empty answer, that reply, a confidence of 0, or a quote that isn't
 *   in the passages (the answer was written from the model's own knowledge).
 * - `unsure`: everything looks answered but the model left out the quote or confidence line.
 */
export type TextbookVerdict = 'found' | 'not_found' | 'unsure'

export function textbookVerdict(answer: { text: string; confidence: number | null; quoteFound?: boolean | null }, passages: number): TextbookVerdict {
  if (passages <= 0 || !answer.text || NOT_FOUND.test(answer.text) || REFUSAL_OPENING.test(openingOf(answer.text)) || answer.confidence === 0 || answer.quoteFound === false) return 'not_found'
  return answer.confidence === null || answer.quoteFound === null ? 'unsure' : 'found'
}
