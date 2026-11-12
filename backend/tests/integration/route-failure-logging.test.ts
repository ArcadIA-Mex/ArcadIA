/**
 * Route-level failures write one structured line with the cause, keyed to the
 * request's access line, and never the prompt, the student's answer or the
 * model's reply.
 */
import { afterEach, beforeEach, expect, test } from 'bun:test'
import { app } from '../../src/index'
import { db } from '../../src/db/client'
import { IDS, resetAll, seedCurriculum } from '../helpers/fixtures'
import { asStudent1, asTeacher1, authed } from '../helpers/auth'
import { installFailingAI, installFixedAI } from '../helpers/ai'
import { setAIHandler } from '../../src/services/openai'
import { setLogSink, type LogEntry } from '../../src/utils/logger'

let entries: LogEntry[] = []
const events = (name: string) => entries.filter((e) => e.event === name)
const access = () => entries.filter((e) => e.event === 'http.request')

/** Search expansion gets real keywords so retrieval finds the seeded book; generation gets `reply`. */
function generationReplies(reply: string) {
  setAIHandler(async (opts) => ({
    text: (opts.maxTokens ?? 600) <= 80 ? 'triángulo,ángulos,suma' : reply,
    tokensUsed: 1, fromCache: false,
  }))
}

beforeEach(() => {
  resetAll()
  seedCurriculum()
  process.env.LOG_LEVEL = 'debug'
  entries = []
  setLogSink((e) => entries.push(e))
})
afterEach(() => {
  setLogSink(null)
  delete process.env.LOG_LEVEL
})

test('a failed student agent request logs agent and prompt size under the request id, not the prompt', async () => {
  installFailingAI()
  const res = await app.request('/api/student/agent', authed(await asStudent1(), {
    method: 'POST', body: { agent: 'busca', prompt: '¿Qué es un triángulo secreto?' },
  }))
  expect(res.status).toBe(500)
  const [failed] = events('student.agent_failed')
  expect(failed).toMatchObject({ level: 'error', agent: 'busca', grade: 7, promptChars: 29, requestId: access()[0].requestId })
  expect(JSON.stringify(entries)).not.toContain('secreto')
})

test('an unparseable generated assignment logs its shape, not the prompt or reply', async () => {
  generationReplies('Lo siento, no puedo ayudar con eso.')
  const res = await app.request('/api/teacher/assignments/generate', authed(await asTeacher1(), {
    method: 'POST', body: { classId: IDS.class1, prompt: '2 problemas privados' },
  }))
  expect(res.status).toBe(422)
  expect(events('assignments.generate_unparsed')).toEqual([expect.objectContaining({
    level: 'warn', promptChars: 20, looksLikeJson: false, looksTruncated: true,
  })])
  const all = JSON.stringify(entries)
  expect(all).not.toContain('privados')
  expect(all).not.toContain('Lo siento')
})

test('a truncated JSON reply is reported as JSON that was cut off', async () => {
  generationReplies('```json\n{"assignmentType":"qa","title":"Tarea","questions":[{"text":"Calcula')
  await app.request('/api/teacher/assignments/generate', authed(await asTeacher1(), {
    method: 'POST', body: { classId: IDS.class1, prompt: '2 problemas' },
  }))
  expect(events('assignments.generate_unparsed')[0]).toMatchObject({ looksLikeJson: true, looksTruncated: true })
})

test('an unreadable AI grade is named GradeParseError on submit and in the teacher batch, without the answer', async () => {
  const published = await app.request('/api/teacher/assignments', authed(await asTeacher1(), {
    method: 'POST', body: { classId: IDS.class1, assignmentType: 'comprehension', title: 'Lectura', instructions: 'Resume el texto.', maxScore: 10 },
  }))
  expect(published.status).toBe(201)
  const assignmentId = (await published.json() as any).id

  installFixedAI('esto no es json')
  const submitted = await app.request(`/api/student/assignments/${assignmentId}/submit`, authed(await asStudent1(), {
    method: 'POST', body: { content: 'Mi respuesta muy personal sobre el texto.' },
  }))
  expect(submitted.status).toBeLessThan(300)
  const [onSubmit] = events('grading.submit_failed')
  expect(onSubmit).toMatchObject({ level: 'warn', assignmentId, reason: 'GradeParseError' })
  // The teacher still sees the full reason on the submission.
  expect((db.query('SELECT grading_error FROM assignment_submissions WHERE id = ?').get(String(onSubmit.submissionId)) as any).grading_error)
    .toContain('No se pudo interpretar la calificación de la IA')

  db.query('UPDATE published_assignments SET rubric = ? WHERE id = ?').run('Claridad y precisión.', assignmentId)
  await app.request(`/api/teacher/assignments/${assignmentId}/ai-grade`, authed(await asTeacher1(), { method: 'POST' }))
  expect(events('grading.batch_item_failed')).toEqual([
    expect.objectContaining({ level: 'warn', assignmentId, submissionId: onSubmit.submissionId, reason: 'GradeParseError' }),
  ])
  expect(JSON.stringify(entries)).not.toContain('muy personal')
})
