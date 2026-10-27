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
