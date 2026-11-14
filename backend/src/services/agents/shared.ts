import type { RagChunk } from '../rag'
import { looksEnglish, translateToSpanish } from '../queryExpander'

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

/** The book, subject and page of the top passages, shown under an answer. */
export function citations(chunks: RagChunk[], count = 3) {
  return chunks.slice(0, count).map(c => ({ libro: c.bookTitle, materia: c.subject, pagina: c.pageApprox }))
}

/**
 * Appended to an answer prompt when the caller needs to know whether the text actually answered
 * the question (the student answer flow falls through to the library and the web when it didn't).
 * One line, no extra AI call.
 */
export const CONFIDENCE_RULE = `ÚLTIMA LÍNEA OBLIGATORIA: termina con una línea aparte exactamente así: "CONFIANZA: N", donde N es un número de 0 a 100 que indica qué tanto los extractos proporcionados responden la pregunta. Usa 0 si no la responden o si dijiste que no encontraste información.`

/**
 * Splits the CONFIANZA line off an answer. The confidence is null when the model left it out,
 * which callers treat like 0: an answer that doesn't say it is grounded isn't trusted as found.
 */
export function splitConfidence(text: string): { text: string; confidence: number | null } {
  const match = /\n?[ \t>*_]*(?:CONFIANZA|CONFIDENCE)[ \t*_]*:[ \t*_]*(\d{1,3})(?:[ \t]*%)?[ \t*_.]*\s*$/i.exec(text)
  if (!match) return { text: text.trim(), confidence: null }
  return { text: text.slice(0, match.index).trim(), confidence: Math.min(100, Number(match[1])) }
}

/** The agents' fixed reply when the textbooks have nothing on the question. */
const NOT_FOUND = /no encontr[ée] (?:suficiente )?informaci[óo]n/i

/**
 * Whether a textbook answer counts as found:
 * - `found`: passages were retrieved, the model reported a confidence above 0, and the answer
 *   isn't the agents' "no encontré información" reply.
 * - `not_found`: no passages, an empty answer, that reply, or a confidence of 0.
 * - `unsure`: everything looks answered but the model left out the confidence line.
 */
export type TextbookVerdict = 'found' | 'not_found' | 'unsure'

export function textbookVerdict(answer: { text: string; confidence: number | null }, passages: number): TextbookVerdict {
  if (passages <= 0 || !answer.text || NOT_FOUND.test(answer.text) || answer.confidence === 0) return 'not_found'
  return answer.confidence === null ? 'unsure' : 'found'
}
