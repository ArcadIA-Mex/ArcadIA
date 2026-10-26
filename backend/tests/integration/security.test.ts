import { beforeEach, expect, test } from 'bun:test'
import { app } from '../../src/index'
import { db } from '../../src/db/client'
import { resetAll, IDS, SCHOOL_ID, SUBJECT_1 } from '../helpers/fixtures'
import { asTeacher1, asStudent1, asStudent3, asAdmin, authed } from '../helpers/auth'
import { setAIHandler } from '../../src/services/openai'
import { signingSecret } from '../../src/utils/jwt'
import { SignJWT } from 'jose'
import { mexicoDayStart } from '../../src/utils/calendar'

beforeEach(resetAll)

test('production secret configuration fails closed', () => {
  for (const secret of ['', 'short', 'arcadia-dev-secret-change-in-production-now']) {
    expect(() => signingSecret(secret, 'production')).toThrow()
    expect(() => signingSecret(secret, undefined)).toThrow()
  }
  expect(signingSecret('x'.repeat(32), 'production').length).toBe(32)
})
test('disabled users and password changes revoke existing sessions', async () => {
  const token = await asTeacher1()
  db.run('UPDATE users SET is_active = 0 WHERE id = ?', [IDS.teacher1])
  expect((await app.request('/api/teacher/classes', authed(token))).status).toBe(401)
  db.run('UPDATE users SET is_active = 1, password_hash = ? WHERE id = ?', ['changed-password-hash', IDS.teacher1])
  expect((await app.request('/api/teacher/classes', authed(token))).status).toBe(401)
})
test('current database role replaces stale token role', async () => {
  const token = await asTeacher1()
  db.run("UPDATE users SET role = 'estudiante', grade = 7, group_name = 'A' WHERE id = ?", [IDS.teacher1])
  expect((await app.request('/api/teacher/classes', authed(token))).status).toBe(403)
})
test('refresh tokens cannot authenticate and logout revokes the session', async () => {
  const refresh = await new SignJWT({ sub: IDS.teacher1, type: 'refresh' }).setProtectedHeader({ alg: 'HS256' }).setExpirationTime('7d').sign(signingSecret())
  expect((await app.request('/api/teacher/classes', authed(refresh))).status).toBe(401)
  const token = await asTeacher1()
  expect((await app.request('/api/auth/logout', authed(token, { method: 'POST' }))).status).toBe(200)
  expect((await app.request('/api/teacher/classes', authed(token))).status).toBe(401)
})
test('teachers cannot claim another group', async () => {
  const token = await asTeacher1()
  expect((await app.request('/api/teacher/classes', authed(token, { method: 'POST', body: { grade: 8, group_name: 'B', subject: 'Lenguajes' } }))).status).toBe(403)
  expect((await app.request('/api/teacher/students/8/B', authed(token))).status).toBe(403)
})
test('ordinary traffic does not spend login attempts', async () => {
  const headers = { 'x-forwarded-for': 'shared-school-ip', 'Content-Type': 'application/json' }
  for (let i = 0; i < 15; i++) expect((await app.request('/health', { headers })).status).toBe(200)
  for (let i = 0; i < 10; i++) expect((await app.request('/api/auth/login', { method: 'POST', headers, body: JSON.stringify({ email: 'missing', password: 'bad' }) })).status).toBe(401)
  expect((await app.request('/api/auth/login', { method: 'POST', headers, body: JSON.stringify({ email: 'missing', password: 'bad' }) })).status).toBe(429)
})
test('quota reservations prevent concurrent overspend and failures refund reservations', async () => {
  db.run('INSERT INTO prompt_limits (id, school_id, student_id, daily_limit, busca_daily_limit) VALUES (?, ?, ?, 1, 1)', ['cap', SCHOOL_ID, IDS.student1])
  setAIHandler(async opts => { await new Promise(resolve => setTimeout(resolve, 20)); return { text: opts.systemPrompt.includes('curriculum scope classifier') ? JSON.stringify({allowed:true,subject:SUBJECT_1}) : 'Explicación', tokensUsed: 1, fromCache: false } })
  const token = await asStudent1()
  const call = () => app.request('/api/student/agent', authed(token, { method: 'POST', body: { agent: 'explica', prompt: 'Ecuaciones' } }))
  expect((await Promise.all([call(), call()])).map(r => r.status).sort()).toEqual([200, 429])
  db.run('DELETE FROM prompt_logs')
  setAIHandler(async () => { throw new Error('test provider failure') })
  expect((await call()).status).toBe(500)
  expect((db.query('SELECT COUNT(*) n FROM prompt_logs').get() as any).n).toBe(0)
})
test('trends exclude other subjects and pedagogy excludes other groups', async () => {
  for (const [id, student, grade, group, subject] of [
    ['owned', IDS.student1, 7, 'A', SUBJECT_1],
    ['other-subject', IDS.student1, 7, 'A', 'Lenguajes'],
    ['other-class', IDS.student3, 8, 'B', null],
  ] as const) db.run('INSERT INTO prompt_logs (id, user_id, school_id, grade, group_name, agent, subject, prompt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [id, student, SCHOOL_ID, grade, group, 'explica', subject, id])
  const token = await asTeacher1()
  const trends = await (await app.request('/api/teacher/trends', authed(token))).json() as any
  expect(trends.agentStats.reduce((n: number, s: any) => n + s.count, 0)).toBe(1)
  const refresh = await app.request('/api/teacher/pedagogy/refresh?grade=8&group=B', authed(token, { method: 'POST', body: {} }))
  expect(refresh.status).toBe(200)
  expect((await refresh.json() as any).prompt_count).toBe(0)
  expect((await app.request('/api/teacher/pedagogy/debug', authed(token))).status).toBe(403)
})
test('pedagogy includes students who have never used an agent', async () => {
  const token = await asTeacher1()
  const pedagogy = await (await app.request('/api/teacher/pedagogy?grade=7&group=A', authed(token))).json() as any
  expect(pedagogy.at_risk.filter((row: any) => row.reason === 'silent').map((row: any) => row.id).sort()).toEqual([IDS.student1, IDS.student2].sort())
})
test('students can read notes and attachments from their own class only', async () => {
  db.run('INSERT INTO class_notes (id, class_id, teacher_id, note_date, content) VALUES (?, ?, ?, ?, ?)', ['note-1', IDS.class1, IDS.teacher1, '2026-10-22', 'Review the water cycle.'])
  db.run('INSERT INTO class_note_files (id, note_id, class_id, teacher_id, filename, mime_type, file_size, file_data) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', ['note-file-1', 'note-1', IDS.class1, IDS.teacher1, 'review.txt', 'text/plain', 4, 'dGVzdA=='])

  const student = await asStudent1()
  const notes = await app.request('/api/student/class-notes', authed(student))
  expect(notes.status).toBe(200)
  expect((await notes.json() as any)[0]).toMatchObject({ subject: SUBJECT_1, content: 'Review the water cycle.' })
  const file = await app.request('/api/student/class-note-files/note-file-1', authed(student))
  expect(file.status).toBe(200)
  expect((await file.json() as any).file_data).toBe('dGVzdA==')

  const otherStudent = await asStudent3()
  expect((await app.request('/api/student/class-notes', authed(otherStudent))).status).toBe(200)
  expect(await (await app.request('/api/student/class-notes', authed(otherStudent))).json()).toEqual([])
  expect((await app.request('/api/student/class-note-files/note-file-1', authed(otherStudent))).status).toBe(404)
})
test('Mexico City midnight does not follow UTC host midnight', () => {
  expect(mexicoDayStart(Date.parse('2026-10-13T05:59:59Z'))).toBe(Date.parse('2026-10-12T06:00:00Z') / 1000)
  expect(mexicoDayStart(Date.parse('2026-10-13T06:00:00Z'))).toBe(Date.parse('2026-10-13T06:00:00Z') / 1000)
})
test('admin can still create a class', async () => {
  expect((await app.request('/api/admin/classes', authed(await asAdmin(), { method: 'POST', body: { teacher_id: IDS.teacher1, grade: 7, group_name: 'C', subject: SUBJECT_1 } }))).status).toBe(201)
})

test('admin deactivation cannot revive a session after reactivation', async () => {
  const token = await asTeacher1()
  const admin = await asAdmin()
  for (const active of [false, true]) {
    expect((await app.request(`/api/admin/users/${IDS.teacher1}`, authed(admin, { method: 'PATCH', body: { is_active: active } }))).status).toBe(200)
  }
  expect((await app.request('/api/teacher/classes', authed(token))).status).toBe(401)
})

test('forwarded headers are ignored unless the deployment trusts its proxy', async () => {
  const mode = process.env.NODE_ENV
  const trust = process.env.TRUST_PROXY
  process.env.NODE_ENV = 'production'
  delete process.env.TRUST_PROXY
  try {
    for (let i = 0; i < 10; i++) expect((await app.request('/api/auth/login', { method: 'POST', headers: { 'x-forwarded-for': `spoof-${i}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'missing', password: 'bad' }) })).status).toBe(401)
    expect((await app.request('/api/auth/login', { method: 'POST', headers: { 'x-forwarded-for': 'new-spoof', 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'missing', password: 'bad' }) })).status).toBe(429)
  } finally {
    if (mode === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = mode
    if (trust === undefined) delete process.env.TRUST_PROXY; else process.env.TRUST_PROXY = trust
  }
})

test('readiness detects missing curriculum independently from liveness', async () => {
  expect((await app.request('/health')).status).toBe(200)
  const ready = await app.request('/ready')
  expect(ready.status).toBe(503)
  const result = await ready.json() as any
  expect(result.grades).toHaveLength(6)
  expect(result.grades.every((g: any) => !g.content && !g.curriculum)).toBe(true)
})


test('subject aliases count in trends and pedagogy without admitting other classes or subjects', async () => {
  const alias = SUBJECT_1.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
  for (const [id, student, grade, group, subject] of [
    ['alias-current', IDS.student1, 7, 'A', alias],
    ['alias-short', IDS.student1, 7, 'A', 'Pensamiento Cientifico'],
    ['alias-old', IDS.student2, 7, 'A', alias],
    ['alias-other-class', IDS.student3, 8, 'B', alias],
    ['alias-other-subject', IDS.student1, 7, 'A', 'Lenguajes'],
  ] as const) db.run('INSERT INTO prompt_logs (id, user_id, school_id, grade, group_name, agent, subject, prompt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [id, student, SCHOOL_ID, grade, group, 'explica', subject, 'Ecuaciones'])
  db.run("UPDATE prompt_logs SET created_at = unixepoch() - 10 * 86400 WHERE id = 'alias-old'")
  const token = await asTeacher1()
  const trends = await (await app.request('/api/teacher/trends', authed(token))).json() as any
  expect(trends.agentStats.reduce((n: number, row: any) => n + row.count, 0)).toBe(2)
  expect(trends.subjectStatsNormalized).toEqual([{ subject: SUBJECT_1, count: 2 }])
  const pedagogy = await (await app.request('/api/teacher/pedagogy', authed(token))).json() as any
  expect(pedagogy.coverage_gaps).toEqual([])
  expect(pedagogy.at_risk.filter((row: any) => row.reason === 'silent').map((row: any) => row.id)).toEqual([IDS.student2])
  setAIHandler(async () => ({ text: '[]', tokensUsed: 1, fromCache: false }))
  const refresh = await app.request('/api/teacher/pedagogy/refresh', authed(token, { method: 'POST', body: {} }))
  expect(refresh.status).toBe(200)
  expect((await refresh.json() as any).prompt_count).toBe(2)
})
test('class roster reports last use beyond the last day', async () => {
  db.run('INSERT INTO prompt_logs (id, user_id, school_id, grade, group_name, agent, subject, prompt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', ['seen-old', IDS.student2, SCHOOL_ID, 7, 'A', 'explica', SUBJECT_1, 'Ecuaciones'])
  db.run("UPDATE prompt_logs SET created_at = unixepoch() - 10 * 86400 WHERE id = 'seen-old'")
  const token = await asTeacher1()
  const rows = await (await app.request('/api/teacher/students/7/A', authed(token))).json() as any[]
  const row = rows.find((r) => r.id === IDS.student2)
  expect(row.last_activity).toBeNull()
  expect(row.last_seen).toBeLessThan(Date.now() / 1000 - 9 * 86400)
  expect(rows.find((r) => r.id === IDS.student1).last_seen).toBeNull()
})
