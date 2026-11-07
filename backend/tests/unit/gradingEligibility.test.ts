import { Database } from 'bun:sqlite'
import { expect, test } from 'bun:test'
import { canRegrade, canRelease, canRetry, hasReadyDraft, UNCERTAIN_OCR, type GradingAssignment, type GradingRow } from '@shared/grading/gradingState'
import { readyDraftSql, regradableSql, releasableSql, retryableSql } from '../../src/services/gradingEligibility'

// The routes use the SQL rules and the UI uses the predicates. Run both over every combination of the
// fields they read and require the same answer, so release, bulk release, retry and regrade cannot drift.

type Case = { assignment: GradingAssignment; row: GradingRow }

function cases(): Case[] {
  const assignments: GradingAssignment[] = [
    { assignment_type: 'upload', rubric: 'Accuracy', rubric_version: 2 },
    { assignment_type: 'upload', rubric: '   ', rubric_version: 2 },
    { assignment_type: 'upload', rubric: null, rubric_version: 2 },
    { assignment_type: 'comprehension', rubric: 'Accuracy', rubric_version: 2 },
  ]
  const out: Case[] = []
  for (const assignment of assignments)
    for (const released of [0, 1])
      for (const status of ['pending', 'graded'] as const)
        for (const grading_token of [null, 'claim'])
          for (const ai_score of [null, 0, 80])
            for (const draft_version of [1, 2])
              for (const grading_method of [null, 'ai', 'manual'] as const)
                for (const score of [null, 70])
                  for (const grading_error of [null, 'grade_provider_failed', UNCERTAIN_OCR])
                    for (const filename of [null, 'paper.pdf'])
                      out.push({ assignment, row: { released, status, grading_token, ai_score, draft_version, grading_method, score, grading_error, filename, grading_attempts: 0 } })
  return out
}

test('SQL eligibility matches the shared predicates for every combination', () => {
  const db = new Database(':memory:')
  db.run(`CREATE TABLE published_assignments (id TEXT PRIMARY KEY, assignment_type TEXT, rubric TEXT, rubric_version INTEGER)`)
  db.run(`CREATE TABLE assignment_submissions (id TEXT PRIMARY KEY, assignment_id TEXT, released INTEGER, status TEXT, grading_token TEXT,
    ai_score REAL, draft_version INTEGER, grading_method TEXT, score REAL, grading_error TEXT)`)
  db.run(`CREATE TABLE assignment_files (submission_id TEXT, filename TEXT)`)
  const all = cases()
  all.forEach(({ assignment, row }, index) => {
    const assignmentId = `a${index}`
    const id = `s${index}`
    db.run('INSERT INTO published_assignments VALUES (?, ?, ?, ?)', [assignmentId, assignment.assignment_type, assignment.rubric, assignment.rubric_version])
    db.run('INSERT INTO assignment_submissions VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [id, assignmentId, row.released, row.status, row.grading_token, row.ai_score, row.draft_version, row.grading_method, row.score, row.grading_error ?? null])
    if (row.filename) db.run('INSERT INTO assignment_files VALUES (?, ?)', [id, row.filename])
  })
  const matching = (where: string) => new Set(db.query(`SELECT id FROM assignment_submissions WHERE ${where}`).all().map(r => (r as { id: string }).id))
  const rules = [
    ['confirm', readyDraftSql(), hasReadyDraft],
    ['release', releasableSql(), canRelease],
    ['retry', retryableSql(), canRetry],
    ['regrade', regradableSql(), canRegrade],
  ] as const
  for (const [name, sql, predicate] of rules) {
    const fromSql = matching(sql)
    const mismatches = all.flatMap(({ assignment, row }, index) =>
      fromSql.has(`s${index}`) === predicate(assignment, row) ? [] : [{ name, assignment, row }])
    expect(mismatches).toEqual([])
    // Each rule must allow some rows, or the comparison proves nothing.
    expect(fromSql.size).toBeGreaterThan(0)
  }
  // Aliased use in a SELECT works the same as the bare table name in an UPDATE.
  expect(matching(`id IN (SELECT s.id FROM assignment_submissions s WHERE ${releasableSql('s')})`)).toEqual(matching(releasableSql()))
})
