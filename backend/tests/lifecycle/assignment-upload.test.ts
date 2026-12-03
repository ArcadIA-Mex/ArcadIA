import { beforeEach, expect, test } from 'bun:test'
import { app } from '../../src/index'
import { db } from '../../src/db/client'
import { resetAll, IDS } from '../helpers/fixtures'
import { asTeacher1, asTeacher2, asStudent1, asStudent2, asStudent3, authed } from '../helpers/auth'
import { validateAssignmentFile, MAX_ASSIGNMENT_FILE_BYTES } from '../../src/services/assignmentFiles'
beforeEach(() => resetAll())
const file = { filename: 'homework.txt', file_data: Buffer.from('My work').toString('base64') }
async function publish() {
  const {installFixedAI} = await import('../helpers/ai')
  installFixedAI('Project accuracy: 100 points.')
  const r = await app.request('/api/teacher/assignments', authed(await asTeacher1(), { method: 'POST', body: {
    classId: IDS.class1, assignmentType: 'upload', title: 'My project', instructions: 'Upload your project.', maxScore: 100,
  } }))
  expect(r.status).toBe(201)
  return (await r.json() as any).id
}
test('file submission ownership, manual release, custom titles and deletion', async () => {
  const id = await publish()
  const s1 = await asStudent1(), s2 = await asStudent2(), s3 = await asStudent3(), t1 = await asTeacher1(), t2 = await asTeacher2()
  const submit = (token: string) => app.request(`/api/student/assignments/${id}/submit-file`, authed(token, { method: 'POST', body: { file, content: 'My project.' } }))
  expect((await submit(s3)).status).toBe(404)
  const response = await submit(s1)
  expect(response.status).toBe(201)
  const sub = (await response.json() as any).id
  expect((await submit(s1)).status).toBe(409)
  const detail = await (await app.request(`/api/student/assignments/${id}`, authed(s1))).json() as any
  expect(detail.title).toBe('My project')
  expect(detail.file.filename).toBe(file.filename)
  expect(detail.score).toBeNull()
  expect(detail.status).toBe('pending')
  for (const [role, token, status] of [['student', s1, 200], ['student', s2, 404], ['student', s3, 404], ['teacher', t1, 200], ['teacher', t2, 404]] as const) {
    const r = await app.request(`/api/${role}/submissions/${sub}/file`, authed(token))
    expect(r.status).toBe(status)
    if (status === 200) expect((await r.json() as any).file_data).toBe(file.file_data)
  }
  expect((await app.request(`/api/teacher/assignments/${id}/ai-grade`, authed(t1, { method: 'POST', body: { rubric: 'Grade it' } }))).status).toBe(200)
  const review = await (await app.request(`/api/teacher/assignments/${id}/submissions`, authed(t1))).json() as any
  expect(review.submissions[0].filename).toBe(file.filename)
  expect((await app.request(`/api/teacher/assignments/submissions/${sub}`, authed(t1, { method: 'PATCH', body: { score: 90, feedback: 'Good work', release: true } }))).status).toBe(200)
  const result = await (await app.request(`/api/student/assignments/${id}`, authed(s1))).json() as any
  expect(result.score).toBe(90)
  expect(result.feedback).toBe('Good work')
  await publish()
  expect((db.query('SELECT title FROM published_assignments WHERE id = ?').get(id) as any).title).toBe('My project')
  expect((await app.request(`/api/teacher/assignments/${id}/hide`, authed(t1, { method: 'POST' }))).status).toBe(200)
  expect(db.query('SELECT * FROM assignment_files WHERE submission_id = ?').get(sub)).toBeNull()
})
test('invalid uploads leave no submission and text cannot bypass the required file', async () => {
  const id = await publish(), token = await asStudent1()
  for (const invalid of [{ ...file, filename: '../file.txt' }, { ...file, file_data: '' }, { ...file, filename: 'file.exe' }, { ...file, file_data: 'not base64' }, { ...file, filename: 'fake.pdf' }]) {
    expect((await app.request(`/api/student/assignments/${id}/submit-file`, authed(token, { method: 'POST', body: { file: invalid } }))).status).toBe(400)
  }
  expect((await app.request(`/api/student/assignments/${id}/submit`, authed(token, { method: 'POST', body: { content: 'Bypass' } }))).status).toBe(400)
  expect(db.query('SELECT * FROM assignment_submissions WHERE assignment_id = ?').get(id)).toBeNull()
  expect(validateAssignmentFile({ ...file, file_data: Buffer.alloc(MAX_ASSIGNMENT_FILE_BYTES + 1, 65).toString('base64') })).toBeNull()
})

test('saved rubric produces a private draft and extra credit is added once', async () => {
  const { processPendingFileGrades } = await import('../../src/services/submissionGradingQueue')
  const { installRecordingAI } = await import('../helpers/ai')
  const t = await asTeacher1(), student = await asStudent1()
  const uploaded = await app.request('/api/teacher/assignments/rubric',authed(t,{method:'POST',body:{file:{filename:'rubric.txt',file_data:Buffer.from('Reward clear reasoning.').toString('base64')}}}))
  expect(uploaded.status).toBe(200)
  const rubric = (await uploaded.json() as any).text
  const id = await publish()
  db.query('UPDATE published_assignments SET rubric = ? WHERE id = ?').run(rubric,id)
  const submitted = await app.request(`/api/student/assignments/${id}/submit-file`,authed(student,{method:'POST',body:{file}}))
  const sub = (await submitted.json() as any).id
  expect((await app.request(`/api/teacher/submissions/${sub}/preview`,authed(t))).status).toBe(200)
  expect((await app.request(`/api/teacher/submissions/${sub}/preview`,authed(await asTeacher2()))).status).toBe(404)
  const calls = installRecordingAI(JSON.stringify({score:95,feedback:'Clear reasoning.'}))
  await processPendingFileGrades()
  expect(calls.length).toBe(1)
  expect(JSON.stringify(calls)).toContain(rubric)
  const draft = db.query('SELECT * FROM assignment_submissions WHERE id = ?').get(sub) as any
  expect(draft.ai_score).toBe(95)
  expect(draft.ai_feedback).toBe('Clear reasoning.')
  expect(draft.released).toBe(0)
  const confirm = (body:any) => app.request(`/api/teacher/assignments/submissions/${sub}/confirm`,authed(t,{method:'POST',body}))
  expect((await confirm({score:95,extraCredit:-1})).status).toBe(400)
  expect((await confirm({score:95,extraCredit:10,feedback:'Reviewed.'})).status).toBe(200)
  expect((await confirm({feedback:'Reviewed again.'})).status).toBe(200)
  const result = await (await app.request(`/api/student/assignments/${id}`,authed(student))).json() as any
  expect(result.score).toBe(105)
  await processPendingFileGrades()
  expect(calls.length).toBe(1)
})

test('file grading logs each attempt under its own job id, at error once retries are exhausted', async () => {
  const { processPendingFileGrades } = await import('../../src/services/submissionGradingQueue')
  const { installFailingAI, installFixedAI } = await import('../helpers/ai')
  const { __setLogSink } = await import('../../src/utils/logger')
  const entries: any[] = []
  process.env.LOG_LEVEL = 'debug'
  __setLogSink((e) => entries.push(e))
  try {
    const id = await publish()
    db.query('UPDATE published_assignments SET rubric = ? WHERE id = ?').run('Reward clear reasoning.', id)
    const sub = (await (await app.request(`/api/student/assignments/${id}/submit-file`, authed(await asStudent1(), { method: 'POST', body: { file } }))).json() as any).id
    // Let the next tick reclaim the job instead of waiting out the 60s back-off.
    const reopen = () => db.query('UPDATE assignment_submissions SET grading_started_at = NULL WHERE id = ?').run(sub)

    installFailingAI()
    for (let i = 0; i < 3; i++) { await processPendingFileGrades(); reopen() }
    const failed = entries.filter((e) => e.event === 'grading.file.failed')
    expect(failed.map((e) => [e.level, e.queueAttempt, e.final, e.stage])).toEqual([
      ['warn', 1, false, 'evaluation'], ['warn', 2, false, 'evaluation'], ['error', 3, true, 'evaluation'],
    ])
    expect(failed[0]).toMatchObject({ submissionId: sub, fileType: 'text/plain', errorClass: 'Error', requestId: `grading-${sub}-a1` })
    expect('error' in failed[0]).toBe(false)
    // Exhausted: a further tick does nothing and logs nothing.
    const before = entries.length
    await processPendingFileGrades()
    expect(entries.length).toBe(before)
    expect(JSON.stringify(entries)).not.toContain('My work')

    // A fresh submission that grades cleanly logs its stages at debug and one info line.
    db.query('DELETE FROM assignment_files WHERE submission_id = ?').run(sub)
    db.query('DELETE FROM assignment_submissions WHERE id = ?').run(sub)
    const sub2 = (await (await app.request(`/api/student/assignments/${id}/submit-file`, authed(await asStudent1(), { method: 'POST', body: { file } }))).json() as any).id
    installFixedAI(JSON.stringify({ score: 80, feedback: 'Bien.' }))
    entries.length = 0
    await processPendingFileGrades()
    // Debug lines trace the stages; the info line is the outcome.
    expect(entries.filter((e) => e.event.startsWith('grading.')).map((e) => `${e.event}:${e.level}`)).toEqual([
      'grading.file.started:debug', 'grading.file.extracted:debug', 'grading.file.graded:info',
    ])
    expect(entries.find((e) => e.event === 'grading.file.graded')).toMatchObject({ submissionId: sub2, queueAttempt: 1, fileType: 'text/plain', requestId: `grading-${sub2}-a1` })
    expect(entries.find((e) => e.event === 'grading.file.extracted')).toMatchObject({ characters: expect.any(Number), hasRubricPlan: false })
  } finally {
    __setLogSink(null)
    delete process.env.LOG_LEVEL
  }
})

test('an unreadable file is logged at the extraction stage with its error class', async () => {
  const { processPendingFileGrades } = await import('../../src/services/submissionGradingQueue')
  const { __setLogSink } = await import('../../src/utils/logger')
  const entries: any[] = []
  process.env.LOG_LEVEL = 'debug'
  __setLogSink((e) => entries.push(e))
  try {
    const id = await publish()
    db.query('UPDATE published_assignments SET rubric = ? WHERE id = ?').run('Reward clear reasoning.', id)
    const sub = (await (await app.request(`/api/student/assignments/${id}/submit-file`, authed(await asStudent1(), { method: 'POST', body: { file } }))).json() as any).id
    // Stored file is now empty text: extraction finds nothing to grade.
    db.query('UPDATE assignment_files SET file_data = ? WHERE submission_id = ?').run(Buffer.from(' ').toString('base64'), sub)
    await processPendingFileGrades()
    const [failed] = entries.filter((e) => e.event === 'grading.file.failed')
    // Error class only: an extraction or loading message can quote the stored file.
    expect(failed).toMatchObject({ level: 'warn', stage: 'extraction', queueAttempt: 1, errorClass: 'Error' })
    expect('error' in failed).toBe(false)
  } finally {
    __setLogSink(null)
    delete process.env.LOG_LEVEL
  }
})
