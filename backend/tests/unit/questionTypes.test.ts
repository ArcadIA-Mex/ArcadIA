/**
 * The generator used to have no notion of question type — every question was
 * `{ text, points }`, so "4 preguntas MCQ" produced four open-ended writing
 * prompts because the model had no field to express "this one has options."
 * These tests pin the validation that catches a malformed mcq/true_false/
 * fill_blank before it reaches a student.
 */
import { describe, expect, test } from 'bun:test'
import { isDeterministicType, normalizeQuestionType, validateTypedQuestion } from '@shared/assessments/questionTypes'

describe('normalizeQuestionType', () => {
  test('recognizes every valid type', () => {
    expect(normalizeQuestionType('mcq')).toBe('mcq')
    expect(normalizeQuestionType('true_false')).toBe('true_false')
    expect(normalizeQuestionType('fill_blank')).toBe('fill_blank')
    expect(normalizeQuestionType('open')).toBe('open')
    expect(normalizeQuestionType('short')).toBe('short')
  })

  test('an unknown or missing type defaults to open', () => {
    expect(normalizeQuestionType(undefined)).toBe('open')
    expect(normalizeQuestionType(null)).toBe('open')
    expect(normalizeQuestionType('essay')).toBe('open')
    expect(normalizeQuestionType('')).toBe('open')
  })

  test('is case- and whitespace-insensitive', () => {
    expect(normalizeQuestionType(' MCQ ')).toBe('mcq')
    expect(normalizeQuestionType('True_False')).toBe('true_false')
  })
})

describe('validateTypedQuestion — mcq', () => {
  test('a well-formed mcq passes with the answer normalized to option text', () => {
    const result = validateTypedQuestion({
      type: 'mcq',
      options: ['180°', '90°', '360°', '270°'],
      answer: '180°',
    })
    expect(result).toEqual({ type: 'mcq', options: ['180°', '90°', '360°', '270°'], answer: '180°' })
  })

  test('answer matching is case-insensitive but the stored answer is the option text', () => {
    const result = validateTypedQuestion({
      type: 'mcq',
      options: ['Verdadero', 'Falso', 'A veces', 'Depende'],
      answer: 'VERDADERO',
    })
    expect(result?.answer).toBe('Verdadero')
  })

  test('rejects fewer than 4 options — the exact defect from the bug report', () => {
    // The model produced a stem with no real options at all, or too few.
    expect(validateTypedQuestion({ type: 'mcq', options: ['A', 'B', 'C'], answer: 'A' })).toBeNull()
  })

  test('rejects more than 4 options', () => {
    expect(
      validateTypedQuestion({ type: 'mcq', options: ['A', 'B', 'C', 'D', 'E'], answer: 'A' }),
    ).toBeNull()
  })

  test('rejects an answer that matches none of the options', () => {
    expect(
      validateTypedQuestion({ type: 'mcq', options: ['A', 'B', 'C', 'D'], answer: 'E' }),
    ).toBeNull()
  })

  test('rejects a missing answer', () => {
    expect(validateTypedQuestion({ type: 'mcq', options: ['A', 'B', 'C', 'D'] })).toBeNull()
  })

  test('blank options do not count toward the required 4', () => {
    expect(
      validateTypedQuestion({ type: 'mcq', options: ['A', 'B', '', 'D'], answer: 'A' }),
    ).toBeNull()
  })
})

describe('validateTypedQuestion — true_false', () => {
  test('accepts explicit Verdadero/Falso options', () => {
    const result = validateTypedQuestion({
      type: 'true_false',
      options: ['Verdadero', 'Falso'],
      answer: 'Falso',
    })
    expect(result).toEqual({ type: 'true_false', options: ['Verdadero', 'Falso'], answer: 'Falso' })
  })

  test('defaults to Verdadero/Falso when the model omits options', () => {
    const result = validateTypedQuestion({ type: 'true_false', answer: 'Verdadero' })
    expect(result?.options).toEqual(['Verdadero', 'Falso'])
  })

  test('rejects an answer outside the two options', () => {
    expect(validateTypedQuestion({ type: 'true_false', answer: 'Tal vez' })).toBeNull()
  })
})

describe('validateTypedQuestion — fill_blank', () => {
  test('accepts any non-empty answer', () => {
    expect(validateTypedQuestion({ type: 'fill_blank', answer: 'lado' })).toEqual({
      type: 'fill_blank',
      answer: 'lado',
    })
  })

  test('rejects a missing or blank answer', () => {
    expect(validateTypedQuestion({ type: 'fill_blank' })).toBeNull()
    expect(validateTypedQuestion({ type: 'fill_blank', answer: '   ' })).toBeNull()
  })
})

describe('validateTypedQuestion — open', () => {
  test('always passes, carries no options or answer', () => {
    expect(validateTypedQuestion({ type: 'open' })).toEqual({ type: 'open' })
    expect(validateTypedQuestion({})).toEqual({ type: 'open' })
  })
})

describe('validateTypedQuestion — short', () => {
  test('accepts a short response without options or an answer key', () => {
    expect(validateTypedQuestion({ type: 'short' })).toEqual({ type: 'short' })
  })
})

describe('isDeterministicType', () => {
  test('mcq and true_false are graded by exact match', () => {
    expect(isDeterministicType('mcq')).toBe(true)
    expect(isDeterministicType('true_false')).toBe(true)
  })

  test('open, short and fill_blank go through the AI rubric grader', () => {
    expect(isDeterministicType('open')).toBe(false)
    expect(isDeterministicType('short')).toBe(false)
    expect(isDeterministicType('fill_blank')).toBe(false)
  })
})
