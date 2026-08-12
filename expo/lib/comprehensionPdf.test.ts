/**
 * A generated "comprehension" assignment has `questions: []` by design — the
 * student answers in one free-text box. Both PDF export screens used to gate
 * their entire export flow on `questions.length > 0`, so a correctly
 * generated comprehension assignment silently produced no PDF at all: no
 * button, no error, nothing. These tests pin the fallback that replaced it.
 */
import { describe, expect, test } from 'bun:test'
import { buildEssayPromptQuestion, needsEssayFallback } from './comprehensionPdf'

describe('needsEssayFallback', () => {
  test('an empty questions array needs the fallback', () => {
    expect(needsEssayFallback(0)).toBe(true)
  })

  test('any real questions mean no fallback is needed', () => {
    expect(needsEssayFallback(1)).toBe(false)
    expect(needsEssayFallback(4)).toBe(false)
  })
})

describe('buildEssayPromptQuestion', () => {
  test('uses the assignment title as the prompt', () => {
    const q = buildEssayPromptQuestion({ title: 'La Revolución Mexicana', maxScore: 100 })
    expect(q.type).toBe('open')
    expect(q.text).toBe('La Revolución Mexicana')
    expect(q.points).toBe(100)
  })

  test('falls back to generic text when there is no title', () => {
    expect(buildEssayPromptQuestion({}).text).toBe('Desarrolla tu respuesta:')
    expect(buildEssayPromptQuestion({ title: '   ' }).text).toBe('Desarrolla tu respuesta:')
    expect(buildEssayPromptQuestion({ title: null }).text).toBe('Desarrolla tu respuesta:')
  })

  test('a zero or missing maxScore defaults to 100, never zero points', () => {
    expect(buildEssayPromptQuestion({ maxScore: 0 }).points).toBe(100)
    expect(buildEssayPromptQuestion({}).points).toBe(100)
    expect(buildEssayPromptQuestion({ maxScore: 40 }).points).toBe(40)
  })

  test('answerLines defaults generously for an essay, not the 3-line default used for short answers', () => {
    expect(buildEssayPromptQuestion({}).answerLines).toBe(18)
    expect(buildEssayPromptQuestion({ answerLines: 10 }).answerLines).toBe(10)
  })

  test('the shape is structurally a PdfOpenQuestion — no adapter needed at the call site', () => {
    const q = buildEssayPromptQuestion({ title: 't', maxScore: 50 });
    expect(Object.keys(q).sort()).toEqual(['answerLines', 'points', 'text', 'type'])
  })
})
