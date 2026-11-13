import { describe, expect, test } from 'bun:test'
import { assignmentSummary, studentAssignments } from '../../src/routes/teacher/classes'

const now = 1_000_000
const row = (over: Record<string, unknown>) => ({ id: 'a', title: 'T', subject: 'S', due_at: null, max_score: 100, created_at: 1, submission_id: null, submitted_at: null, released: 0, score: null, ai_score: null, ...over })

describe('student assignment history', () => {
  test('derives each status and hides unreleased scores', () => {
    const items = studentAssignments([
      row({ id: 'missing', due_at: now - 10 }),
      row({ id: 'upcoming', due_at: now + 10 }),
      row({ id: 'waiting', submission_id: 's1', submitted_at: now - 5, ai_score: 90 }),
      row({ id: 'late', due_at: now - 100, submission_id: 's2', submitted_at: now - 50, released: 1, score: 15, max_score: 20 }),
    ], now)
    expect(items.map(i => [i.id, i.status, i.score, i.late])).toEqual([
      ['missing', 'missing', null, false],
      ['upcoming', 'not_submitted', null, false],
      ['waiting', 'submitted', null, false],
      ['late', 'graded', 15, true],
    ])
  })

  test('averages released grades as percentages of each maximum', () => {
    const items = studentAssignments([
      row({ id: 'a', submission_id: 's1', released: 1, score: 15, max_score: 20 }),
      row({ id: 'b', submission_id: 's2', released: 1, score: 90, max_score: 100 }),
      row({ id: 'c', submission_id: 's3', ai_score: 10 }),
      row({ id: 'd', due_at: now - 1 }),
    ], now)
    expect(assignmentSummary(items)).toEqual({ assigned: 4, submitted: 3, late: 0, missing: 1, awaitingReview: 1, graded: 2, average: 82.5 })
    expect(assignmentSummary([]).average).toBeNull()
  })
})
