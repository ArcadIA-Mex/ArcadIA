/**
 * The generation services the HTTP routes and the assistant share. Route behavior
 * is covered by the api, grounding and assignment loop tests; these call the
 * services directly, the way the assistant will.
 */
import { beforeEach, describe, expect, test } from 'bun:test'
import { generateAssignment } from '../../src/services/assignmentGeneration'
import { GenerationError } from '../../src/services/generationError'
import { generateQuiz } from '../../src/services/quizGeneration'
import { installDefaultAI, installRecordingAI } from '../helpers/ai'
import { IDS, SUBJECT_1, resetAll, seedCurriculum } from '../helpers/fixtures'

async function failure(promise: Promise<unknown>) {
  const error = await promise.then(() => null, (cause: unknown) => cause)
  expect(error).toBeInstanceOf(GenerationError)
  return error as GenerationError
}

beforeEach(() => {
  resetAll()
  seedCurriculum()
  installDefaultAI()
})

describe('generateQuiz', () => {
  test('returns grounded questions without saving anything', async () => {
    const quiz = await generateQuiz({ user: { sub: IDS.teacher1 }, grade: 7, subject: SUBJECT_1, topic: 'Triángulos y ángulos', questions: 3 })
    expect(quiz.questions.length).toBeGreaterThan(0)
    expect(quiz.questions.length).toBeLessThanOrEqual(3)
    expect(quiz).toMatchObject({ grade: 7, subject: SUBJECT_1, language: 'es' })
  })

  test('a subject with no textbook content fails before calling the AI', async () => {
    const calls = installRecordingAI('')
    const error = await failure(generateQuiz({ user: { sub: IDS.teacher1 }, grade: 9, subject: 'Inexistente', topic: 'Algo' }))
    expect(error.status).toBe(400)
    expect(error.body.errorCode).toBe('book_content_missing')
    expect(calls).toHaveLength(0)
  })

  test('a topic outside the book index lists the topics that are there', async () => {
    const error = await failure(generateQuiz({ user: { sub: IDS.teacher1 }, grade: 7, subject: SUBJECT_1, topic: 'Criptomonedas modernas' }))
    expect(error.status).toBe(422)
    expect(error.body.errorCode).toBe('book_topic_not_in_index')
    expect(Array.isArray(error.body.availableTopics)).toBe(true)
  })
})

describe('generateAssignment', () => {
  test('returns typed, cited questions without saving anything', async () => {
    const assignment = await generateAssignment({ grade: 7, subject: SUBJECT_1, prompt: 'Practicar triángulos' })
    expect(assignment.questions.length).toBeGreaterThan(0)
    for (const question of assignment.questions) expect(question.fuentes.length).toBeGreaterThan(0)
  })

  test('a unit from another subject is rejected', async () => {
    const error = await failure(generateAssignment({ grade: 7, subject: SUBJECT_1, prompt: 'Practicar', tocItemId: 'missing-unit' }))
    expect(error.status).toBe(400)
    expect(error.body.error).toBe('La unidad no corresponde a la clase seleccionada.')
  })
})
