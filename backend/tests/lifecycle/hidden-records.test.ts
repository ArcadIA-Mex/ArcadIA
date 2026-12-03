/**
 * "Delete" hides: the item and its child rows move into hidden_records, one archive row each,
 * leave every live read, can be restored for 30 days, and are purged after that.
 */
import { afterEach, beforeEach, expect, test } from 'bun:test'
import { app } from '../../src/index'
import { db } from '../../src/db/client'
import { IDS, SCHOOL_ID, resetAll } from '../helpers/fixtures'
import { asAdmin, asStudent1, asTeacher1, asTeacher2, authed } from '../helpers/auth'
import { hiddenRetentionDays, hideRecord, purgeHiddenRecords, restoreHiddenRecord, RestoreError } from '../../src/services/hiddenRecords'
import { __setLogSink, type LogEntry } from '../../src/utils/logger'

let entries: LogEntry[] = []
beforeEach(() => {
  resetAll()
  process.env.LOG_LEVEL = 'debug'
  entries = []
  __setLogSink((e) => entries.push(e))
})
afterEach(() => {
  __setLogSink(null)
  delete process.env.LOG_LEVEL
})

const count = (sql: string, ...params: unknown[]) => Number((db.query(sql).get(...(params as any[])) as { n: number }).n)
const file = { filename: 'homework.txt', file_data: Buffer.from('My work').toString('base64') }

/** An upload assignment with one student's file submission. */
async function assignmentWithSubmission(title = 'My project') {
  const { installFixedAI } = await import('../helpers/ai')
  installFixedAI('Project accuracy: 100 points.')
  const created = await app.request('/api/teacher/assignments', authed(await asTeacher1(), { method: 'POST', body: {
    classId: IDS.class1, assignmentType: 'upload', title, instructions: 'Upload your project.', maxScore: 100,
  } }))
  expect(created.status).toBe(201)
  const id = (await created.json() as { id: string }).id
  const submitted = await app.request(`/api/student/assignments/${id}/submit-file`, authed(await asStudent1(), { method: 'POST', body: { file, content: 'My project.' } }))
  expect(submitted.status).toBe(201)
  return { id, submissionId: (await submitted.json() as { id: string }).id }
}

test('hiding an assignment archives it with its submission and file; restoring brings all of it back', async () => {
  const { id, submissionId } = await assignmentWithSubmission()
  const teacher = await asTeacher1()
  expect((await app.request(`/api/teacher/assignments/${id}/hide`, authed(teacher, { method: 'POST' }))).status).toBe(200)

  // Gone from every live table and from the student's and teacher's views.
  expect(count('SELECT COUNT(*) AS n FROM published_assignments WHERE id = ?', id)).toBe(0)
  expect(count('SELECT COUNT(*) AS n FROM assignment_submissions WHERE id = ?', submissionId)).toBe(0)
  expect(count('SELECT COUNT(*) AS n FROM assignment_files WHERE submission_id = ?', submissionId)).toBe(0)
  expect((await app.request(`/api/student/assignments/${id}`, authed(await asStudent1()))).status).toBe(404)
  expect(((await (await app.request('/api/teacher/assignments', authed(teacher))).json()) as { id: string }[]).map(a => a.id)).not.toContain(id)

  // One archive row per live row, all under one hide_id; the item first, each row's parent before it.
  const archived = db.query("SELECT * FROM hidden_records WHERE entity = 'assignment' AND record_id = ? ORDER BY row_order").all(id) as any[]
  expect(new Set(archived.map(r => r.hide_id)).size).toBe(1)
  expect(archived.map(r => [r.row_order, r.table_name])).toEqual([[0, 'published_assignments'], [1, 'assignment_submissions'], [2, 'assignment_files']])
  for (const row of archived) expect(row).toMatchObject({ school_id: SCHOOL_ID, hidden_by: IDS.teacher1 })
  expect(JSON.parse(archived[0].row_json).id).toBe(id)
  expect(JSON.parse(archived[1].row_json).id).toBe(submissionId)
  expect(JSON.parse(archived[2].row_json).file_data).toBe(file.file_data)
  expect(entries.filter(e => e.event === 'record.hidden')).toEqual([expect.objectContaining({
    level: 'info', entity: 'assignment', recordId: id, userId: IDS.teacher1, schoolId: SCHOOL_ID,
    childRows: { assignment_submissions: 1, assignment_files: 1, bulk_grading_sessions: 0, bulk_grading_documents: 0 },
  })])
  expect(JSON.stringify(entries)).not.toContain('My project')

  const restored = await restoreHiddenRecord('assignment', id, 'test-operator')
  expect(restored.childRows).toEqual({ assignment_submissions: 1, assignment_files: 1 })
  expect(count('SELECT COUNT(*) AS n FROM hidden_records')).toBe(0)
  const detail = await (await app.request(`/api/student/assignments/${id}`, authed(await asStudent1()))).json() as any
  expect(detail.title).toBe('My project')
  expect(detail.file.filename).toBe(file.filename)
  expect(entries.filter(e => e.event === 'record.restored')).toEqual([expect.objectContaining({ entity: 'assignment', recordId: id, restoredBy: 'test-operator' })])
}, 30_000)

test('a restored assignment is numbered again with the rest of its class', async () => {
  const first = await assignmentWithSubmission('')
  await assignmentWithSubmission('')
  const teacher = await asTeacher1()
  const numbers = () => (db.query('SELECT id, assignment_number AS n FROM published_assignments ORDER BY assignment_number').all() as { id: string; n: number }[])
  await app.request(`/api/teacher/assignments/${first.id}/hide`, authed(teacher, { method: 'POST' }))
  expect(numbers().map(r => r.n)).toEqual([1])
  await restoreHiddenRecord('assignment', first.id, 'test-operator')
  // Numbered with the rest again: no gap and no duplicate (their order ties on creation time here).
  expect(numbers().map(r => r.n)).toEqual([1, 2])
  expect(numbers().map(r => r.id)).toContain(first.id)
}, 30_000)

test('a restore refuses, and keeps the archive, when something took the item\'s place or its parent is gone', async () => {
  const insertFile = (id: string) => db.run(`INSERT INTO user_files (id, client_upload_id, user_id, school_id, owner_role, filename, mime_type, size_bytes, sha256, status)
    VALUES (?, ?, ?, ?, 'docente', 'notas.txt', 'text/plain', 5, 'same-bytes', 'ready')`, [id, `upload-${id}`, IDS.teacher1, SCHOOL_ID])
  insertFile('file-a')
  const teacher = await asTeacher1()
  expect((await app.request('/api/teacher/files/file-a/hide', authed(teacher, { method: 'POST' }))).status).toBe(200)
  // The same file uploaded again while the first copy was hidden.
  insertFile('file-b')
  const conflict = await restoreHiddenRecord('user_file', 'file-a', 'test-operator').catch(error => error)
  expect(conflict).toBeInstanceOf(RestoreError)
  expect(conflict.reason).toBe('conflict')
  expect(count("SELECT COUNT(*) AS n FROM hidden_records WHERE record_id = 'file-a'")).toBe(1)

  db.run(`INSERT INTO classes (id, teacher_id, school_id, grade, group_name, subject) VALUES ('class-gone', ?, ?, 7, 'Z', 'Lenguajes')`, [IDS.teacher1, SCHOOL_ID])
  db.run(`INSERT INTO lesson_plans (id, teacher_id, school_id, class_id, title, topic, minutes, content_json, revision, created_at, updated_at)
    VALUES ('plan-1', ?, ?, 'class-gone', 'Plan', 'Topic', 45, '{}', 1, unixepoch(), unixepoch())`, [IDS.teacher1, SCHOOL_ID])
  expect((await app.request('/api/teacher/lessons/plan-1/hide', authed(teacher, { method: 'POST' }))).status).toBe(200)
  db.run("DELETE FROM classes WHERE id = 'class-gone'")
  const orphan = await restoreHiddenRecord('lesson_plan', 'plan-1', 'test-operator').catch(error => error)
  expect(orphan.reason).toBe('missing_parent')
  expect(count("SELECT COUNT(*) AS n FROM hidden_records WHERE record_id = 'plan-1'")).toBe(1)
  expect(entries.filter(e => e.event === 'record.restore_refused').map(e => e.reason)).toEqual(['conflict', 'missing_parent'])

  expect((await restoreHiddenRecord('quiz', 'never-hidden', 'test-operator').catch(error => error)).reason).toBe('not_found')
})

test('restoring a file warns when it takes its owner over the file limit', async () => {
  const { MAX_USER_FILES } = await import('@shared/files/contract')
  const insertFile = (n: number) => db.run(`INSERT INTO user_files (id, client_upload_id, user_id, school_id, owner_role, filename, mime_type, size_bytes, sha256, status)
    VALUES (?, ?, ?, ?, 'docente', 'notas.txt', 'text/plain', 5, ?, 'ready')`, [`file-${n}`, `upload-${n}`, IDS.teacher1, SCHOOL_ID, `sha-${n}`])
  for (let n = 0; n < MAX_USER_FILES; n++) insertFile(n)
  expect((await app.request('/api/teacher/files/file-0/hide', authed(await asTeacher1(), { method: 'POST' }))).status).toBe(200)
  // The freed slot is used while the first file is hidden.
  insertFile(MAX_USER_FILES)
  const restored = await restoreHiddenRecord('user_file', 'file-0', 'test-operator')
  expect(restored.warnings).toEqual([expect.stringContaining(`over the limit of ${MAX_USER_FILES}`)])
  expect(entries.filter(e => e.event === 'record.restored')).toEqual([expect.objectContaining({ overFileLimit: true })])
})

test('only the owner can hide, and a refused hide stores nothing', async () => {
  const { id } = await assignmentWithSubmission()
  expect((await app.request(`/api/teacher/assignments/${id}/hide`, authed(await asTeacher2(), { method: 'POST' }))).status).toBe(404)
  expect((await app.request(`/api/teacher/assignments/${id}/hide`, authed(await asStudent1(), { method: 'POST' }))).status).toBe(403)
  expect(count('SELECT COUNT(*) AS n FROM hidden_records')).toBe(0)
  expect(count('SELECT COUNT(*) AS n FROM published_assignments WHERE id = ?', id)).toBe(1)
}, 30_000)

test('the delete routes are gone, including the two with no screen', async () => {
  const { id } = await assignmentWithSubmission()
  for (const [path, token] of [
    [`/api/teacher/assignments/${id}`, await asTeacher1()],
    ['/api/teacher/quiz-attempts/any-attempt', await asTeacher1()],
    [`/api/admin/classes/${IDS.class1}`, await asAdmin()],
  ] as const) expect((await app.request(path, authed(token, { method: 'DELETE' }))).status).toBe(404)
  expect(count('SELECT COUNT(*) AS n FROM published_assignments WHERE id = ?', id)).toBe(1)
  expect(count('SELECT COUNT(*) AS n FROM classes WHERE id = ?', IDS.class1)).toBe(1)
}, 30_000)

test('archived items are purged after the retention window, and only then', async () => {
  const day = 86400
  const now = Date.now()
  // An old quiz with one attempt (two archive rows), and a recent lesson plan.
  for (const [id, entity, table, row_order, age] of [
    ['old-quiz', 'quiz', 'published_quizzes', 0, hiddenRetentionDays + 1],
    ['old-attempt', 'quiz', 'quiz_attempts', 1, hiddenRetentionDays + 1],
    ['recent', 'lesson_plan', 'lesson_plans', 0, hiddenRetentionDays - 1],
  ] as const) {
    db.run(`INSERT INTO hidden_records (id, hide_id, entity, record_id, table_name, row_order, school_id, hidden_by, hidden_at, row_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '{}')`,
      [id, `${entity}-hide`, entity, `${entity}-record`, table, row_order, SCHOOL_ID, IDS.teacher1, Math.floor(now / 1000) - age * day])
  }
  // Counted per item, not per archive row.
  expect(await purgeHiddenRecords(now)).toEqual({ quiz: 1 })
  expect((db.query('SELECT id FROM hidden_records').all() as { id: string }[]).map(r => r.id)).toEqual(['recent'])
  expect(entries.filter(e => e.event === 'record.purged')).toEqual([expect.objectContaining({ level: 'info', entity: 'quiz', count: 1 })])
})

test('a hidden student attachment goes when its own 30-day expiry passes, not 30 days after hiding', async () => {
  const day = 86400
  const now = Date.now()
  const nowSeconds = Math.floor(now / 1000)
  // Uploaded 29 days ago, so it expires tomorrow; deleted (hidden) today.
  db.run(`INSERT INTO user_files (id, client_upload_id, user_id, school_id, owner_role, filename, mime_type, size_bytes, sha256, status, text_content, expires_at)
    VALUES ('attachment', 'upload-attachment', ?, ?, 'estudiante', 'foto.png', 'image/png', 5, 'sha-attachment', 'ready', 'Texto leído de la foto', ?)`,
    [IDS.student1, SCHOOL_ID, nowSeconds + day])
  // A teacher's file has no expiry and stays for the full retention window.
  db.run(`INSERT INTO user_files (id, client_upload_id, user_id, school_id, owner_role, filename, mime_type, size_bytes, sha256, status)
    VALUES ('teacher-file', 'upload-teacher-file', ?, ?, 'docente', 'notas.txt', 'text/plain', 5, 'sha-teacher', 'ready')`, [IDS.teacher1, SCHOOL_ID])
  expect((await app.request('/api/student/files/attachment/hide', authed(await asStudent1(), { method: 'POST' }))).status).toBe(200)
  expect((await app.request('/api/teacher/files/teacher-file/hide', authed(await asTeacher1(), { method: 'POST' }))).status).toBe(200)

  expect(await purgeHiddenRecords(now)).toEqual({})
  expect(await purgeHiddenRecords(now + 2 * day * 1000)).toEqual({ user_file: 1 })
  expect((db.query('SELECT record_id FROM hidden_records').all() as { record_id: string }[]).map(r => r.record_id)).toEqual(['teacher-file'])
  expect(JSON.stringify(db.query('SELECT row_json FROM hidden_records').all())).not.toContain('Texto leído')
  expect(entries.filter(e => e.event === 'record.purged')).toEqual([expect.objectContaining({ entity: 'user_file', count: 1, reason: 'expired' })])
})

test('hideRecord accepts only the tables hidden items live in, and one plain condition', async () => {
  const base = { entity: 'lesson_plan' as const, recordId: 'x', schoolId: SCHOOL_ID, hiddenBy: IDS.teacher1 }
  await expect(hideRecord({ ...base, item: { table: 'users', where: 'id = ?', params: ['x'] } })).rejects.toThrow('lives in lesson_plans')
  await expect(hideRecord({ ...base, item: { table: 'lesson_plans', where: 'id = ?', params: ['x'] }, children: [{ table: 'sessions', where: 'id = ?', params: ['x'] }] }))
    .rejects.toThrow('not a table that can be hidden')
  await expect(hideRecord({ ...base, item: { table: 'lesson_plans', where: "id = ?; DELETE FROM users", params: ['x'] } })).rejects.toThrow('one plain WHERE clause')
  expect(count('SELECT COUNT(*) AS n FROM users')).toBeGreaterThan(0)
  expect(count('SELECT COUNT(*) AS n FROM hidden_records')).toBe(0)
})

test('a discarded draft is archived and leaves the draft list', async () => {
  const teacher = await asTeacher1()
  const content = { version: 1, title: 'Fracciones', instructions: 'Resuelve cada pregunta.', assignmentType: 'qa', maxScore: 100, dueAt: null, unitId: null,
    questions: [{ type: 'open', text: '¿Qué es una fracción?', points: 10 }], fuentes: [] }
  const created = await app.request('/api/teacher/drafts', authed(teacher, { method: 'POST', body: { classId: IDS.class1, kind: 'tarea', content } }))
  expect(created.status).toBe(201)
  const draft = await created.json() as { id: string }
  expect((await app.request(`/api/teacher/drafts/${draft.id}/hide`, authed(teacher, { method: 'POST' }))).status).toBe(200)
  expect(count('SELECT COUNT(*) AS n FROM assessment_drafts WHERE id = ?', draft.id)).toBe(0)
  expect(count("SELECT COUNT(*) AS n FROM hidden_records WHERE entity = 'draft' AND record_id = ?", draft.id)).toBe(1)
  expect(((await (await app.request('/api/teacher/drafts', authed(teacher))).json()) as { drafts: { id: string }[] }).drafts).toEqual([])
})
