import { describe, expect, test } from 'bun:test'
import { criteriaScores, questionBreakdown } from '../../src/routes/teacher/assignments'

const plan = { mode: 'points', criteria: [{ id: 'c1', label: 'Definición', maxPoints: 25 }, { id: 'c2', label: 'Ejemplos', maxPoints: 20 }] }

describe('submission breakdowns sent to the teacher', () => {
  test('labels each criterion from the plan the grader used and keeps only results', () => {
    const audit = JSON.stringify({ systemPrompt: 'secret prompt', plan, response: { feedback: 'Bien', criteria: [
      { id: 'c1', score: 25, explanation: 'Define bien.', evidence: ['cita 1'] },
      { id: 'c2', score: 12, explanation: 'Un ejemplo flojo.', evidence: [42, 'cita 2'] },
    ] } })
    const rows = criteriaScores(audit, null)
    expect(rows).toEqual([
      { id: 'c1', label: 'Definición', maxPoints: 25, score: 25, explanation: 'Define bien.', evidence: ['cita 1'] },
      { id: 'c2', label: 'Ejemplos', maxPoints: 20, score: 12, explanation: 'Un ejemplo flojo.', evidence: ['cita 2'] },
    ])
    expect(JSON.stringify(rows)).not.toContain('secret prompt')
  })

  test('falls back to the assignment plan and tolerates missing or malformed audits', () => {
    const audit = JSON.stringify({ response: { criteria: [{ id: 'c2', score: 20, explanation: 'Excelente.' }] } })
    expect(criteriaScores(audit, JSON.stringify(plan))?.[0]).toMatchObject({ label: 'Ejemplos', maxPoints: 20, score: 20, evidence: [] })
    expect(criteriaScores(null, null)).toBeNull()
    expect(criteriaScores('{not json', null)).toBeNull()
    expect(criteriaScores(JSON.stringify({ response: { score: 80 } }), null)).toBeNull()
  })

  test('parses question breakdowns and drops incomplete rows', () => {
    const raw = JSON.stringify([{ question: '1', score: 5, maxPoints: 10, feedback: 'Bien' }, { question: '2', score: 'x' }])
    expect(questionBreakdown(raw)).toEqual([{ question: '1', score: 5, maxPoints: 10, feedback: 'Bien' }])
    expect(questionBreakdown(null)).toBeNull()
    expect(questionBreakdown('[]')).toBeNull()
  })
})
