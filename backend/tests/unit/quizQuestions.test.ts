import { describe, expect, test } from 'bun:test'
import { QUIZ_LIMITS, validateQuizQuestions } from '@shared/assessments/quizQuestions'

const question = { pregunta: '¿2 + 2?', opciones: ['3', '4', '5'], respuesta: '4', explicacion: 'Suma.' }

describe('validateQuizQuestions', () => {
  test('accepts well formed questions and keeps only the known fields', () => {
    expect(validateQuizQuestions([{ ...question, extra: true }])).toEqual({ ok: true, questions: [question] })
  })

  test('matches the answer the way students are graded and stores the exact option', () => {
    const result = validateQuizQuestions([{ ...question, opciones: ['Verdadero', 'Falso'], respuesta: ' verdadero ' }])
    expect(result.ok && result.questions[0]!.respuesta).toBe('Verdadero')
  })

  test('a missing explanation becomes empty text', () => {
    const { explicacion: _, ...withoutExplanation } = question
    const result = validateQuizQuestions([withoutExplanation])
    expect(result.ok && result.questions[0]!.explicacion).toBe('')
  })

  test('reports the problem and the question it found it in', () => {
    expect(validateQuizQuestions([question, { ...question, respuesta: '7' }])).toEqual({ ok: false, problem: 'answer', index: 1 })
    expect(validateQuizQuestions([{ ...question, opciones: ['4', ' 4'] }])).toEqual({ ok: false, problem: 'options', index: 0 })
    expect(validateQuizQuestions([{ ...question, explicacion: 4 }])).toEqual({ ok: false, problem: 'explanation', index: 0 })
    expect(validateQuizQuestions([null])).toEqual({ ok: false, problem: 'shape', index: 0 })
  })

  test('enforces the count and length limits', () => {
    expect(validateQuizQuestions([])).toEqual({ ok: false, problem: 'count', index: null })
    expect(validateQuizQuestions('preguntas')).toEqual({ ok: false, problem: 'count', index: null })
    expect(validateQuizQuestions(Array.from({ length: QUIZ_LIMITS.maxQuestions }, () => question)).ok).toBe(true)
    expect(validateQuizQuestions(Array.from({ length: QUIZ_LIMITS.maxQuestions + 1 }, () => question)).ok).toBe(false)
    expect(validateQuizQuestions([{ ...question, opciones: ['1', '2', '3', '4', '5', '6', '4 '] }]).ok).toBe(false)
    expect(validateQuizQuestions([{ ...question, pregunta: 'x'.repeat(QUIZ_LIMITS.questionChars + 1) }]).ok).toBe(false)
  })
})
