import { beforeEach, expect, test, spyOn } from 'bun:test'
import { app } from '../../src/index'
import { db } from '../../src/db/client'
import { resetAll, SCHOOL_ID, IDS } from '../helpers/fixtures'
import { asAdmin, asStudent1, asTeacher1, asTeacher2, authed } from '../helpers/auth'
import { purgeExpiredFeatureUsage, saveFeatureUsage, usageCutoff } from '../../src/services/featureUsage'
import { USAGE_PAIRS, serverUsageEvent, type UsageFeature } from '../../../shared/featureUsage'
const event = () => ({ id: crypto.randomUUID(), feature: 'trends' as const, action: 'view' as const })
beforeEach(resetAll)
const send = (token: string, events: unknown, extra = {}) => app.request('/api/usage/events', authed(token, { method: 'POST', body: { events, ...extra } }))
test('usage requires an authenticated teacher; aggregates require an admin', async () => {
  expect((await app.request('/api/usage/events', { method: 'POST' })).status).toBe(401)
  for (const token of [await asAdmin(), await asStudent1()]) expect((await send(token, [event()])).status).toBe(403)
  expect((await app.request('/api/admin/feature-usage', authed(await asTeacher1()))).status).toBe(403)
})
test('accepted events derive school, role, and time on the server; retries deduplicate', async () => {
  const token = await asTeacher1(); const row = event()
  expect(await (await send(token, [row, row])).json()).toEqual({ accepted: 1 })
  expect(await (await send(token, [row])).json()).toEqual({ accepted: 0 })
  const saved = db.query('SELECT * FROM feature_usage_events').get() as any
  expect(Object.keys(saved).sort()).toEqual(['school_id', 'event_id', 'role', 'feature', 'action', 'origin', 'created_at'].sort())
  expect(saved.school_id).toBe(SCHOOL_ID); expect(saved.role).toBe('docente'); expect(saved.origin).toBe('ui')
  expect(saved.created_at).toBeGreaterThan(Math.floor(Date.now() / 1000) - 5)
})
test('rejects content, spoofed origin/identity/time, invalid pairs, and oversized batches atomically', async () => {
  const token = await asTeacher1()
  for (const extra of [{ schoolId: 'other' }, { role: 'admin' }, { content: 'private' }]) expect((await send(token, [event()], extra)).status).toBe(400)
  for (const extra of [{ content: 'private' }, { origin: 'server' }, { created_at: 1 }, { action: 'generated' }, { feature: 'unknown' }, { id: 'student-name' }]) expect((await send(token, [event(), { ...event(), ...extra }])).status).toBe(400)
  for (const rows of [[], Array.from({ length: 21 }, event), null]) expect((await send(token, rows)).status).toBe(400)
  expect((await send(token, [event()], { content: 'x'.repeat(17000) })).status).toBe(413)
  expect(db.query('SELECT COUNT(*) AS n FROM feature_usage_events').get()).toEqual({ n: 0 })
})
test('admin totals are scoped to the current school and expose only aggregates', async () => {
  const row = event()
  await send(await asTeacher1(), [row])
  db.run("INSERT INTO schools (id, name, code) VALUES ('other-school', 'Other', 'OTHER')")
  await saveFeatureUsage('other-school', 'docente', [row], 'ui')
  const response = await app.request('/api/admin/feature-usage?days=7', authed(await asAdmin()))
  expect(response.status).toBe(200)
  const body = await response.json() as any
  expect(body.summary).toEqual([{ feature: 'trends', action: 'view', origin: 'ui', count: 1 }])
  expect(body.daily.reduce((sum: number, day: any) => sum + day.count, 0)).toBe(1)
  expect(JSON.stringify(body)).not.toContain(row.id)
  expect(JSON.stringify(body)).not.toContain('school-test')
  for (const query of ['schoolId=other-school', 'days=31', 'days=0', 'days=1.5', 'feature=unknown']) expect((await app.request(`/api/admin/feature-usage?${query}`, authed(await asAdmin()))).status).toBe(400)
  expect((await (await app.request('/api/admin/feature-usage?feature=grading_review', authed(await asAdmin()))).json() as any).summary).toEqual([])
})
test('cleanup removes events at and before the retention boundary', async () => {
  const now = Date.now(); const cutoff = usageCutoff(now)
  for (const time of [cutoff - 1, cutoff, cutoff + 1]) db.run('INSERT INTO feature_usage_events VALUES (?, ?, ?, ?, ?, ?, ?)', [SCHOOL_ID, crypto.randomUUID(), 'docente', 'trends', 'view', 'ui', time])
  await purgeExpiredFeatureUsage(now)
  expect(db.query('SELECT created_at FROM feature_usage_events').all()).toEqual([{ created_at: cutoff + 1 }])
})
test('the ingestion limit follows the client IP, not the account', async () => {
  const from = async (token: string, ip: string) => app.request('/api/usage/events', authed(token, { method: 'POST', ip, body: { events: [event()] } }))
  const token = await asTeacher1()
  for (let i = 0; i < 600; i++) expect((await from(token, '192.0.2.10')).status).toBe(200)
  expect((await from(await asTeacher2(), '192.0.2.10')).status).toBe(429)
  expect((await from(token, '192.0.2.11')).status).toBe(200)
})

test('only successful teacher actions produce completion events and telemetry failure preserves publication', async () => {
  const token = await asTeacher1()
  const publish = (body: unknown) => app.request('/api/teacher/quizzes/publish', authed(token, { method: 'POST', body }))
  expect((await publish({ classId: IDS.class1, questions: [] })).status).toBe(400)
  expect(db.query('SELECT COUNT(*) AS n FROM feature_usage_events').get()).toEqual({ n: 0 })
  const body = { classId: IDS.class1, questions: [{ pregunta: 'Pregunta sintética', opciones: ['a', 'b', 'c', 'd'], respuesta: 'a', explicacion: 'Porque sí.' }] }
  expect((await publish(body)).status).toBe(201)
  expect(db.query('SELECT feature, action, origin FROM feature_usage_events').all()).toEqual([{ feature: 'assessment_creation', action: 'created', origin: 'server' }])
  const { db: runtime } = await import('../../src/db/runtime')
  const original = runtime.query.bind(runtime)
  const spy = spyOn(runtime, 'query').mockImplementation((sql: string) => {
    if (sql.includes('INSERT INTO feature_usage_events')) throw new Error('synthetic telemetry outage')
    return original(sql)
  })
  try { expect((await publish(body)).status).toBe(201) } finally { spy.mockRestore() }
  expect(db.query('SELECT COUNT(*) AS n FROM published_quizzes').get()).toEqual({ n: 2 })
})
test('the assistant, lesson plans and teacher files map to server events, and every catalog pair fits the schema', async () => {
  expect(serverUsageEvent('POST', '/api/teacher/assistant')).toEqual({ feature: 'assistant', action: 'generated' })
  expect(serverUsageEvent('POST', '/api/teacher/lessons')).toEqual({ feature: 'lesson_plans', action: 'generated' })
  expect(serverUsageEvent('POST', '/api/teacher/files')).toEqual({ feature: 'teacher_files', action: 'created' })
  expect(serverUsageEvent('POST', '/api/teacher/assistant/turns/t-1/retry')).toBeNull()
  expect(serverUsageEvent('GET', '/api/teacher/lessons')).toBeNull()
  expect(serverUsageEvent('PUT', '/api/teacher/lessons/l-1')).toBeNull()
  let pairs = 0
  for (const origin of ['ui', 'server'] as const) {
    for (const [feature, actions] of Object.entries(USAGE_PAIRS[origin])) {
      for (const action of actions ?? []) {
        pairs++
        expect(await saveFeatureUsage(SCHOOL_ID, 'docente', [{ id: crypto.randomUUID(), feature: feature as UsageFeature, action }], origin)).toBe(1)
      }
    }
  }
  expect(db.query('SELECT COUNT(*) AS n FROM feature_usage_events').get()).toEqual({ n: pairs })
})
test('a teacher file upload counts once on the server, without its name or text', async () => {
  const token = await asTeacher1()
  const body = { clientUploadId: 'usage-upload-0001', file: { filename: 'privado-notas.txt', mime_type: 'text/plain', file_data: Buffer.from('Notas privadas de la clase').toString('base64') } }
  const response = await app.request('/api/teacher/files', authed(token, { method: 'POST', body }))
  expect(response.status).toBeLessThan(300)
  const rows = db.query("SELECT feature, action, origin FROM feature_usage_events").all()
  expect(rows).toEqual([{ feature: 'teacher_files', action: 'created', origin: 'server' }])
  expect(JSON.stringify(db.query('SELECT * FROM feature_usage_events').all())).not.toContain('privado')
})
