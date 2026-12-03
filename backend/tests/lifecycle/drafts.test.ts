/**
 * Assessment drafts: owner scoping, revision checks, publish exactly once, and
 * never visible to students.
 */
import { beforeEach, describe, expect, test } from 'bun:test'
import { app } from '../../src/index'
import { db } from '../../src/db/client'
import { createDraft } from '../../src/services/assessmentDrafts'
import { IDS, SCHOOL_ID, SUBJECT_1, resetAll } from '../helpers/fixtures'
import { asStudent1, asTeacher1, asTeacher2, authed } from '../helpers/auth'

const QUESTION = { pregunta: '¿Cuánto suman los ángulos de un triángulo?', opciones: ['90°', '180°'], respuesta: '180°', explicacion: '' }
const quizContent = (title = 'Triángulos') => ({ version: 1, title, questions: [QUESTION], timeLimitMinutes: null })
const assignmentContent = (title = 'Fracciones') => ({
  version: 1, title, instructions: 'Resuelve cada pregunta.', assignmentType: 'qa', maxScore: 100, dueAt: null, unitId: null,
  questions: [{ type: 'open', text: '¿Qué es una fracción?', points: 10 }], fuentes: [],
})

async function request(token: string, path: string, method = 'GET', body?: unknown) {
  const res = await app.request(path, authed(token, { method, ...(body === undefined ? {} : { body }) }))
  return { status: res.status, body: await res.json().catch(() => null) as any }
}

const count = (table: string) => (db.query(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n

beforeEach(resetAll)

describe('draft ownership', () => {
  test('a teacher creates, reads and lists their own drafts', async () => {
    const token = await asTeacher1()
    const created = await request(token, '/api/teacher/drafts', 'POST', { classId: IDS.class1, kind: 'cuestionario', content: quizContent() })
    expect(created.status).toBe(201)
    expect(created.body).toMatchObject({ kind: 'cuestionario', classId: IDS.class1, status: 'draft', origin: 'wizard', revision: 1, title: 'Triángulos', published: null })
    expect((await request(token, `/api/teacher/drafts/${created.body.id}`)).body.content).toEqual(quizContent())
    expect((await request(token, '/api/teacher/drafts')).body.drafts.map((d: any) => d.id)).toEqual([created.body.id])
  })

  test('other teachers, other schools and students cannot reach a draft', async () => {
    const created = await request(await asTeacher1(), '/api/teacher/drafts', 'POST', { classId: IDS.class1, kind: 'tarea', content: assignmentContent() })
    const id = created.body.id
    const teacher2 = await asTeacher2()
    expect((await request(teacher2, `/api/teacher/drafts/${id}`)).status).toBe(404)
    expect((await request(teacher2, `/api/teacher/drafts/${id}`, 'PUT', { revision: 1, content: assignmentContent('Mío') })).status).toBe(404)
    expect((await request(teacher2, `/api/teacher/drafts/${id}/hide`, 'POST')).status).toBe(404)
    expect((await request(teacher2, '/api/teacher/drafts')).body.drafts).toEqual([])
    expect((await request(teacher2, '/api/teacher/drafts', 'POST', { classId: IDS.class1, kind: 'tarea', content: assignmentContent() })).status).toBe(404)
    expect((await request(await asStudent1(), '/api/teacher/drafts')).status).toBe(403)

    // A row in another school is invisible even to the same teacher id.
    db.run('INSERT INTO schools (id, name, code) VALUES (?, ?, ?)', ['school-2', 'Otra', 'T2'])
    db.run('UPDATE assessment_drafts SET school_id = ? WHERE id = ?', ['school-2', id])
    expect((await request(await asTeacher1(), `/api/teacher/drafts/${id}`)).status).toBe(404)
  })

  test('content is checked for the draft kind', async () => {
    const token = await asTeacher1()
    for (const body of [
      { classId: IDS.class1, kind: 'cuestionario', content: assignmentContent() },
      { classId: IDS.class1, kind: 'tarea', content: { ...assignmentContent(), questions: [{ type: 'essay', text: 'x', points: 1 }] } },
      { classId: IDS.class1, kind: 'informe', content: quizContent() },
      { classId: IDS.class1, kind: 'tarea', content: { ...assignmentContent(), version: 2 } },
    ]) {
      const res = await request(token, '/api/teacher/drafts', 'POST', body)
      expect(res.status).toBe(400)
      expect(res.body.errorCode).toBe('draft_invalid')
    }
    expect(count('assessment_drafts')).toBe(0)
  })
})

describe('draft edits', () => {
  test('an edit needs the current revision', async () => {
    const token = await asTeacher1()
    const { body: draft } = await request(token, '/api/teacher/drafts', 'POST', { classId: IDS.class1, kind: 'cuestionario', content: quizContent() })
    const saved = await request(token, `/api/teacher/drafts/${draft.id}`, 'PUT', { revision: 1, content: quizContent('Ángulos') })
    expect(saved.status).toBe(200)
    expect(saved.body).toMatchObject({ revision: 2, title: 'Ángulos' })
    const stale = await request(token, `/api/teacher/drafts/${draft.id}`, 'PUT', { revision: 1, content: quizContent('Otro') })
    expect(stale.status).toBe(409)
    expect(stale.body).toMatchObject({ errorCode: 'draft_changed', draft: { revision: 2, title: 'Ángulos' } })
  })

  test('the generation block keeps the files a draft was grounded on', async () => {
    const token = await asTeacher1()
    const generation = { prompt: 'Fotosíntesis', fileIds: ['file-a', 'file-b'], language: 'es' }
    const { body: draft } = await request(token, '/api/teacher/drafts', 'POST', { classId: IDS.class1, kind: 'tarea', content: { ...assignmentContent(), generation } })
    expect((await request(token, `/api/teacher/drafts/${draft.id}`)).body.content.generation).toEqual(generation)
    const saved = await request(token, `/api/teacher/drafts/${draft.id}`, 'PUT', { revision: 1, content: { ...assignmentContent('Plantas'), generation } })
    expect(saved.body.content.generation.fileIds).toEqual(['file-a', 'file-b'])
    const tooMany = { ...generation, fileIds: Array.from({ length: 11 }, (_, i) => `file-${i}`) }
    expect((await request(token, '/api/teacher/drafts', 'POST', { classId: IDS.class1, kind: 'tarea', content: { ...assignmentContent(), generation: tooMany } })).status).toBe(400)
  })

  test('a discarded draft is gone for its owner', async () => {
    const token = await asTeacher1()
    const { body: draft } = await request(token, '/api/teacher/drafts', 'POST', { classId: IDS.class1, kind: 'tarea', content: assignmentContent() })
    expect((await request(token, `/api/teacher/drafts/${draft.id}/hide`, 'POST')).status).toBe(200)
    expect((await request(token, `/api/teacher/drafts/${draft.id}`)).status).toBe(404)
    expect((await request(token, '/api/teacher/drafts')).body.drafts).toEqual([])
  })

  test('the same assistant action never creates two drafts', async () => {
    const owner = { sub: IDS.teacher1, schoolId: SCHOOL_ID }
    const input = { classId: IDS.class1, kind: 'cuestionario', content: quizContent(), origin: 'assistant' as const, sourceActionId: 'action-1' }
    const [first, second] = await Promise.all([createDraft(owner, input), createDraft(owner, input)])
    expect(second.id).toBe(first.id)
    expect(count('assessment_drafts')).toBe(1)
  })
})

describe('publishing a draft', () => {
  test('a quiz draft publishes once; a second publish rolls back', async () => {
    const token = await asTeacher1()
    const { body: draft } = await request(token, '/api/teacher/drafts', 'POST', { classId: IDS.class1, kind: 'cuestionario', content: quizContent() })
    const published = await request(token, '/api/teacher/quizzes/publish', 'POST', { classId: IDS.class1, questions: [QUESTION], draftId: draft.id })
    expect(published.status).toBe(201)
    expect((await request(token, `/api/teacher/drafts/${draft.id}`)).body).toMatchObject({ status: 'published', published: { kind: 'quiz', id: published.body.id } })

    const again = await request(token, '/api/teacher/quizzes/publish', 'POST', { classId: IDS.class1, questions: [QUESTION], draftId: draft.id })
    expect(again.status).toBe(409)
    expect(again.body.errorCode).toBe('draft_published')
    expect(count('published_quizzes')).toBe(1)

    const edit = await request(token, `/api/teacher/drafts/${draft.id}`, 'PUT', { revision: 1, content: quizContent('Tarde') })
    expect(edit.status).toBe(409)
    expect(edit.body.errorCode).toBe('draft_published')
  })

  test('an assignment draft publishes as an assignment, and a quiz draft cannot', async () => {
    const token = await asTeacher1()
    const { body: quizDraft } = await request(token, '/api/teacher/drafts', 'POST', { classId: IDS.class1, kind: 'cuestionario', content: quizContent() })
    const assignment = { classId: IDS.class1, title: 'Fracciones', instructions: 'Resuelve.', assignmentType: 'qa', questions: [{ type: 'open', text: '¿Qué es una fracción?', points: 10 }] }
    const wrongKind = await request(token, '/api/teacher/assignments', 'POST', { ...assignment, draftId: quizDraft.id })
    expect(wrongKind.status).toBe(409)
    expect(count('published_assignments')).toBe(0)

    const { body: draft } = await request(token, '/api/teacher/drafts', 'POST', { classId: IDS.class1, kind: 'tarea', content: assignmentContent() })
    const published = await request(token, '/api/teacher/assignments', 'POST', { ...assignment, draftId: draft.id })
    expect(published.status).toBe(201)
    expect((await request(token, `/api/teacher/drafts/${draft.id}`)).body.published).toEqual({ kind: 'assignment', id: published.body.id })
  })

  test('another teacher cannot publish my draft', async () => {
    const { body: draft } = await request(await asTeacher1(), '/api/teacher/drafts', 'POST', { classId: IDS.class1, kind: 'tarea', content: assignmentContent() })
    db.run(`INSERT INTO classes (id, teacher_id, school_id, grade, group_name, subject) VALUES ('class-t2-7a', ?, ?, 7, 'A', ?)`, [IDS.teacher2, SCHOOL_ID, SUBJECT_1])
    const res = await request(await asTeacher2(), '/api/teacher/assignments', 'POST', {
      classId: 'class-t2-7a', instructions: 'Resuelve.', assignmentType: 'qa', questions: [{ type: 'open', text: 'x', points: 1 }], draftId: draft.id,
    })
    expect(res.status).toBe(409)
    expect(count('published_assignments')).toBe(0)
  })

  test('students never see drafts', async () => {
    await request(await asTeacher1(), '/api/teacher/drafts', 'POST', { classId: IDS.class1, kind: 'tarea', content: assignmentContent('Borrador secreto') })
    await request(await asTeacher1(), '/api/teacher/drafts', 'POST', { classId: IDS.class1, kind: 'cuestionario', content: quizContent('Cuestionario secreto') })
    const work = await request(await asStudent1(), '/api/student/work')
    expect(work.status).toBe(200)
    expect(JSON.stringify(work.body)).not.toContain('secreto')
  })
})
