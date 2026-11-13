/**
 * Log lines from the mass grading and rubric pipelines: ids, stages and reason
 * codes only, never a student's name or work.
 */
import { afterEach, beforeEach, expect, spyOn, test } from 'bun:test'
import { app } from '../../src/index'
import { db } from '../../src/db/client'
import { db as runtimeDb } from '../../src/db/runtime'
import { resetAll, IDS } from '../helpers/fixtures'
import { asStudent1, asTeacher1, authed } from '../helpers/auth'
import { setAIHandler, type AICallOptions } from '../../src/services/openai'
import { processMassGrading } from '../../src/services/massGrading'
import { processPendingFileGrades } from '../../src/services/submissionGradingQueue'
import { gradeWithPlan, type RubricPlan } from '../../src/services/rubricPipeline'
import { __setLogSink, type LogEntry } from '../../src/utils/logger'

let entries: LogEntry[] = []
const events = (name: string) => entries.filter((e) => e.event === name)
beforeEach(() => {
  resetAll()
  entries = []
  process.env.LOG_LEVEL = 'debug'
  __setLogSink((e) => entries.push(e))
})
afterEach(() => {
  __setLogSink(null)
  delete process.env.LOG_LEVEL
})

const file = { filename: 'paper.png', file_data: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0]).toString('base64') }
async function setup() {
  const token = await asTeacher1()
  const response = await app.request('/api/teacher/assignments', authed(token, { method: 'POST', body: { classId: IDS.class1, title: 'Batch', instructions: 'Review', assignmentType: 'upload', rubric: 'Reward reasoning', maxScore: 100 } }))
  const id = (await response.json() as any).id
  return { token, id, upload: (paperId: string) => app.request(`/api/teacher/mass-grading/${id}/files`, authed(token, { method: 'POST', body: { id: paperId, file } })) }
}
const reply = (text: string) => ({ text, tokensUsed: 1, fromCache: false })
const identifyAs = (identity: (opts: AICallOptions) => string) => setAIHandler(async (opts) =>
  opts.image ? reply('Nombre: Ana Prueba\nA sufficiently long response.\nConfianza: ALTA')
    : opts.systemPrompt.startsWith('Read only') ? reply(identity(opts))
    : reply(JSON.stringify({ score: 85, feedback: 'Bien' })))

test('mass grading logs each identity decision, and an uncertain name as an expected outcome', async () => {
  const { upload } = await setup()
  identifyAs(() => JSON.stringify({ name: 'Ana Prueba', confident: true }))
  await upload('paper-identifier-1'); await processMassGrading()
  expect(events('grading.mass.identity')).toEqual([expect.objectContaining({
    level: 'info', documentId: 'paper-identifier-1', identityConfident: true, hasName: true, hasRosterMatch: true,
  })])
  expect(events('grading.mass.paper_failed')).toEqual([])

  identifyAs(() => JSON.stringify({ name: 'Ana Prueba', confident: false }))
  await upload('paper-identifier-2'); await processMassGrading()
  expect(events('grading.mass.paper_failed')).toEqual([expect.objectContaining({
    level: 'info', documentId: 'paper-identifier-2', stage: 'identifying', code: 'mass_name_uncertain', errorClass: 'NameUncertainError',
  })])
  expect(JSON.stringify(entries)).not.toContain('Ana Prueba')
})

test('an AI failure while identifying a paper is a warning with the retry code', async () => {
  const { upload } = await setup()
  identifyAs(() => { throw new Error('Unavailable') })
  await upload('paper-identifier-3'); await processMassGrading()
  expect(events('grading.mass.paper_failed')).toEqual([expect.objectContaining({
    level: 'warn', stage: 'identifying', code: 'mass_provider_retry', errorClass: 'Error',
  })])
})

test('a teacher retry logs which submissions were queued', async () => {
  const { token, id, upload } = await setup()
  setAIHandler(async (opts) => {
    if (opts.image) return reply('Nombre: Ana Prueba\nA sufficiently long response.\nConfianza: ALTA')
    if (opts.systemPrompt.startsWith('Read only')) return reply(JSON.stringify({ name: 'Ana Prueba', confident: true }))
    throw new Error('Unavailable')
  })
  await upload('paper-identifier-4'); await processMassGrading(); await processPendingFileGrades()
  const sub = db.query('SELECT id FROM assignment_submissions WHERE assignment_id = ?').get(id) as { id: string }
  await app.request(`/api/teacher/mass-grading/${id}/retry-grading`, authed(token, { method: 'POST', body: { submissionId: sub.id } }))
  expect(events('grading.retry_queued')).toEqual([expect.objectContaining({
    level: 'info', assignmentId: id, requestedSubmissionId: sub.id, count: 1, queuedSubmissionIds: [sub.id],
  })])
})

test('each failed rubric grading attempt is a warning with its stage, never the student text', async () => {
  const plan: RubricPlan = { version: 1, source: 'Accuracy 100.', maxScore: 100, mode: 'points', criteria: [
    { id: 'accuracy', label: 'Accuracy', source: 'Accuracy 100.', maxPoints: 100, levels: [] },
  ], rules: [], questions: [] }
  setAIHandler(async () => reply('not json at all'))
  const trace = { assignmentId: 'a-1', submissionId: 's-1', queueAttempt: 1 }
  await expect(gradeWithPlan(plan, 'secret student passage.', '{}', trace)).rejects.toThrow('requires teacher review')
  expect(events('rubric.grade_attempt_failed').map((e) => [e.level, e.attempt, e.stage, e.errorClass])).toEqual([
    ['warn', 1, 'response-json', 'SyntaxError'], ['warn', 2, 'response-json', 'SyntaxError'],
  ])
  expect(events('rubric.grade_attempt_failed')[0]).toMatchObject({ ...trace, criterionCount: 1, passageCount: 1 })
  expect(JSON.stringify(entries)).not.toContain('secret student passage')
})

test('an uninterpretable rubric is a warning with the validator reason, never the rubric text', async () => {
  setAIHandler(async () => reply('no json here'))
  const res = await app.request('/api/teacher/assignments/rubric/interpret', authed(await asTeacher1(), {
    method: 'POST', body: { source: 'Private rubric wording for the class.', maxScore: 10 },
  }))
  expect(res.status).toBe(422)
  expect(events('rubric.interpret_failed')).toEqual([expect.objectContaining({ level: 'warn', detail: expect.stringContaining('Rubric interpretation response was invalid') })])
  expect(JSON.stringify(entries)).not.toContain('Private rubric wording')
})

test('a damaged stored rubric plan is an error with the job ids', async () => {
  const { gradeSubmissionWithAI } = await import('../../src/services/assignmentGrading')
  const trace = { assignmentId: 'a-2', submissionId: 's-2', queueAttempt: 1 }
  await expect(gradeSubmissionWithAI({ trace, rubricPlan: '{broken', assignmentType: 'upload', instructions: 'x', questions: [],
    rubric: 'Accuracy 100.', maxScore: 100, subject: 'Ciencias', studentName: 'Estudiante', submissionContent: 'answer' })).rejects.toThrow()
  expect(events('rubric.plan_invalid')).toEqual([expect.objectContaining({ level: 'error', ...trace, detail: 'Invalid stored JSON' })])
})

test('a database failure after the name check is a warning, not an expected outcome', async () => {
  const { upload } = await setup()
  // A misspelled but recognisable name: the paper is saved as a suggested match for the teacher.
  setAIHandler(async (opts) => reply(opts.image
    ? 'Nombre: Ana Pruebo\nA sufficiently long response.\nConfianza: ALTA'
    : JSON.stringify({ name: 'Ana Pruebo', confident: true })))
  const realRun = runtimeDb.run.bind(runtimeDb)
  const spy = spyOn(runtimeDb, 'run').mockImplementation(((sql: string, params?: unknown[]) => {
    if (Array.isArray(params) && String(params[0]).startsWith('suggested:')) throw new Error('disk I/O error')
    return realRun(sql, params as never)
  }) as typeof runtimeDb.run)
  try {
    await upload('paper-identifier-5'); await processMassGrading()
  } finally {
    spy.mockRestore()
  }
  // The saved code is still the one the teacher's screen expects; only the level tells them apart.
  expect(events('grading.mass.paper_failed')).toEqual([expect.objectContaining({
    level: 'warn', stage: 'identifying', code: 'mass_name_uncertain', errorClass: 'Error',
  })])
})

test('a grading job whose lease runs out is logged as superseded, not as a failure', async () => {
  const { id } = await setup()
  const sub = (await (await app.request(`/api/student/assignments/${id}/submit-file`, authed(await asStudent1(), {
    method: 'POST', body: { file: { filename: 'homework.txt', file_data: Buffer.from('My work').toString('base64') } },
  }))).json() as { id: string }).id
  // Renew the lease every few milliseconds instead of every 30 seconds.
  const realSetInterval = globalThis.setInterval
  const spy = spyOn(globalThis, 'setInterval').mockImplementation(((fn: () => void) => realSetInterval(fn, 5)) as typeof setInterval)
  setAIHandler(async () => {
    // Another worker takes the job while this one waits on the AI, so the next renewal fails.
    db.run("UPDATE assignment_submissions SET grading_token = 'another-worker' WHERE id = ?", [sub])
    await new Promise((resolve) => setTimeout(resolve, 40))
    return reply(JSON.stringify({ score: 80, feedback: 'Bien' }))
  })
  try {
    await processPendingFileGrades()
  } finally {
    spy.mockRestore()
  }
  expect(events('grading.file.failed')).toEqual([])
  expect(events('grading.file.superseded')).toEqual([expect.objectContaining({
    level: 'info', submissionId: sub, stage: 'evaluation', reason: 'lease_lost',
  })])
  // The other worker's claim is untouched.
  expect(db.query('SELECT grading_token FROM assignment_submissions WHERE id = ?').get(sub)).toEqual({ grading_token: 'another-worker' })
})
