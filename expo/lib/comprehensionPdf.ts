/**
 * A "comprehension"-type assignment (reading comprehension, essay-style) has
 * no discrete questions by design — the student answers in one free-text box,
 * and `questions` comes back as `[]` from the generator.
 *
 * Both PDF export screens gate their question editor and export button on
 * `questions.length > 0`, so a correctly-generated comprehension assignment
 * used to vanish after "Generar": no button, no error, no explanation.
 *
 * This synthesizes a single essay-style question so the assignment flows
 * through the existing open-question PDF machinery unchanged. It uses the
 * assignment title as the prompt rather than repeating the instructions
 * text, which already prints in its own box above the questions.
 *
 * No React Native import on purpose — exportPdf.ts pulls in `react-native` at
 * module scope and cannot be loaded under `bun test`; this file can be.
 */

export interface EssayPromptQuestion {
  type: 'open'
  text: string
  points: number
  answerLines: number
}

export function needsEssayFallback(questionCount: number): boolean {
  return questionCount === 0
}

export function buildEssayPromptQuestion(opts: {
  title?: string | null
  maxScore?: number | null
  answerLines?: number
}): EssayPromptQuestion {
  const maxScore = opts.maxScore ?? 0
  return {
    type: 'open',
    text: opts.title?.trim() || 'Desarrolla tu respuesta:',
    points: maxScore > 0 ? maxScore : 100,
    answerLines: opts.answerLines ?? 18,
  }
}
