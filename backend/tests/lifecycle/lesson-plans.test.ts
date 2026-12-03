/**
 * Lesson plans: grounded generation, owner scoping, revision checks and one plan per
 * assistant action.
 */
import { beforeEach, describe, expect, test } from 'bun:test'
import { app } from '../../src/index'
import { db } from '../../src/db/client'
import { LESSON_PLAN_MARKER, generateLessonPlan } from '../../src/services/lessonPlanGeneration'
import { LESSON_PLAN_JSON, installDefaultAI, installRecordingAI, installSequencedAI } from '../helpers/ai'
import { IDS, SCHOOL_ID, SUBJECT_2, insertTocItem, resetAll, seedCurriculum } from '../helpers/fixtures'
import { asStudent1, asTeacher1, asTeacher2, authed } from '../helpers/auth'

async function request(token: string, path: string, method = 'GET', body?: unknown) {
  const res = await app.request(path, authed(token, { method, ...(body === undefined ? {} : { body }) }))
  return { status: res.status, body: await res.json().catch(() => null) as any }
}

const count = (table: string) => (db.query(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n
const unitId = (name: string) => (db.query('SELECT id FROM toc_items WHERE unit_name = ?').get(name) as { id: string }).id
const triangles = () => ({ classId: IDS.class1, unitId: unitId('Triángulos y ángulos'), minutes: 50 })

/** A model reply shaped like LESSON_PLAN_JSON with some fields replaced. */
function planReply(changes: Record<string, unknown>) {
  return JSON.stringify({ ...JSON.parse(LESSON_PLAN_JSON), ...changes })
}

async function createPlan(token?: string) {
  const res = await request(token ?? await asTeacher1(), '/api/teacher/lessons', 'POST', triangles())
  expect(res.status).toBe(201)
  return res.body
}

beforeEach(() => {
  resetAll()
  installDefaultAI()
  seedCurriculum()
})

describe('generation', () => {
  test('a plan is grounded in the unit and every source is a real chunk', async () => {
    const calls = installRecordingAI(LESSON_PLAN_JSON)
    const created = await request(await asTeacher1(), '/api/teacher/lessons', 'POST', { ...triangles(), lessonDate: '2026-11-10' })
    expect(created.status).toBe(201)
    expect(created.body).toMatchObject({
      classId: IDS.class1, grade: 7, groupName: 'A', title: 'Ángulos interiores del triángulo', topic: 'Triángulos y ángulos',
      minutes: 50, lessonDate: '2026-11-10', revision: 1,
    })

    // The prompt carried the unit and the book passage, with handles to cite.
    expect(calls).toHaveLength(1)
    expect(calls[0]!.systemPrompt).toContain('UNIDAD: Triángulos y ángulos')
    expect(calls[0]!.systemPrompt).toContain('[F1')
    expect(calls[0]!.systemPrompt).toContain('suma siempre es 180 grados')
    expect(calls[0]!.systemPrompt).not.toContain('ciclos biogeoquimicos')

    const { sections } = created.body.content
    for (const key of ['inicio', 'desarrollo', 'cierre']) {
      expect(sections[key].fuentes.length).toBeGreaterThan(0)
      for (const source of sections[key].fuentes) {
        const row = db.query('SELECT book_title, page_approx FROM pdf_chunks WHERE id = ?').get(source.chunkId) as any
        expect(row).toBeTruthy()
        expect(source.libro).toBe(row.book_title)
        expect(source.pagina).toBe(row.page_approx)
      }
    }
    expect(sections.inicio.minutes + sections.desarrollo.minutes + sections.cierre.minutes).toBe(50)
    expect((await request(await asTeacher1(), `/api/teacher/lessons/${created.body.id}`)).body).toEqual(created.body)
  })

  test('section minutes are refitted to the lesson length', async () => {
    installRecordingAI(planReply({ inicio: { minutos: 5, actividades: ['Activa.'], fuentes: ['F1'] } }))
    const res = await request(await asTeacher1(), '/api/teacher/lessons', 'POST', { ...triangles(), minutes: 90 })
    expect(res.status).toBe(201)
    const { inicio, desarrollo, cierre } = res.body.content.sections
    expect(inicio.minutes + desarrollo.minutes + cierre.minutes).toBe(90)
    expect(desarrollo.minutes).toBeGreaterThan(inicio.minutes)
  })

  test('a section citing a handle that was never offered keeps no source', async () => {
    installRecordingAI(planReply({ cierre: { minutos: 10, actividades: ['Comparte una conclusión.'], fuentes: ['F99'] } }))
    const res = await request(await asTeacher1(), '/api/teacher/lessons', 'POST', triangles())
    expect(res.status).toBe(201)
    expect(res.body.content.sections.cierre.fuentes).toEqual([])
    expect(res.body.content.sections.desarrollo.fuentes.length).toBeGreaterThan(0)
  })

  test('a plan that cites nothing is retried once, then fails without saving', async () => {
    const uncited = planReply(Object.fromEntries(['inicio', 'desarrollo', 'cierre'].map(key => [key, { minutos: 10, actividades: ['Algo.'], fuentes: [] }])))
    const calls = installSequencedAI([uncited, 'no es json'])
    const res = await request(await asTeacher1(), '/api/teacher/lessons', 'POST', triangles())
    expect(res.status).toBe(422)
    expect(res.body.errorCode).toBe('lesson_generation_failed')
    expect(calls).toHaveLength(2)
    expect(count('lesson_plans')).toBe(0)
  })

  test('the retry recovers from malformed output', async () => {
    const calls = installSequencedAI(['```json\n{"titulo": "roto"', LESSON_PLAN_JSON])
    expect((await request(await asTeacher1(), '/api/teacher/lessons', 'POST', triangles())).status).toBe(201)
    expect(calls).toHaveLength(2)
  })

  test('requests the book cannot serve are rejected before any model call', async () => {
    const calls = installRecordingAI(LESSON_PLAN_JSON)
    const teacher1 = await asTeacher1()
    const otherUnit = insertTocItem({ grade: 8, subject: SUBJECT_2, unitName: 'Textos narrativos' })
    const cases: Array<[Record<string, unknown>, number, string]> = [
      [{ ...triangles(), minutes: 20 }, 400, 'lesson_invalid'],
      [{ ...triangles(), minutes: 121 }, 400, 'lesson_invalid'],
      [{ ...triangles(), minutes: 45.5 }, 400, 'lesson_invalid'],
      [{ ...triangles(), lessonDate: '2026-02-30' }, 400, 'lesson_invalid'],
      [{ classId: IDS.class1, minutes: 50 }, 400, 'lesson_topic_required'],
      [{ ...triangles(), unitId: otherUnit }, 400, 'lesson_unit_invalid'],
    ]
    for (const [body, status, errorCode] of cases) {
      const res = await request(teacher1, '/api/teacher/lessons', 'POST', body)
      expect({ status: res.status, errorCode: res.body.errorCode }).toEqual({ status, errorCode })
    }
    // teacher2's class has no textbook loaded.
    const noBook = await request(await asTeacher2(), '/api/teacher/lessons', 'POST', { classId: IDS.class2, topic: 'Cuentos', minutes: 50 })
    expect(noBook).toMatchObject({ status: 400, body: { errorCode: 'book_content_missing' } })
    expect(calls).toHaveLength(0)
    expect(count('lesson_plans')).toBe(0)
  })

  test('a topic without a unit still retrieves from the class book', async () => {
    const calls = installRecordingAI(LESSON_PLAN_JSON)
    const res = await request(await asTeacher1(), '/api/teacher/lessons', 'POST', { classId: IDS.class1, topic: 'triangulos', minutes: 50 })
    expect(res.status).toBe(201)
    expect(res.body).toMatchObject({ topic: 'triangulos', unitId: null })
    expect(calls.find(call => call.systemPrompt.includes(LESSON_PLAN_MARKER))!.systemPrompt).toContain('suma siempre es 180 grados')
  })
})

describe('ownership', () => {
  test('other teachers, other schools and students get nothing', async () => {
    const plan = await createPlan()
    const teacher2 = await asTeacher2()
    expect((await request(teacher2, `/api/teacher/lessons/${plan.id}`)).status).toBe(404)
    expect((await request(teacher2, `/api/teacher/lessons/${plan.id}`, 'PUT', { revision: 1, content: plan.content })).status).toBe(404)
    expect((await request(teacher2, `/api/teacher/lessons/${plan.id}/hide`, 'POST')).status).toBe(404)
    expect((await request(teacher2, '/api/teacher/lessons')).body.lessons).toEqual([])
    expect((await request(await asStudent1(), '/api/teacher/lessons')).status).toBe(403)

    // Generating for someone else's class is refused before the model is called.
    const calls = installRecordingAI(LESSON_PLAN_JSON)
    const foreign = await request(teacher2, '/api/teacher/lessons', 'POST', triangles())
    expect(foreign).toMatchObject({ status: 404, body: { errorCode: 'class_not_found' } })
    expect(calls).toHaveLength(0)

    // A row in another school is invisible even to the same teacher id.
    db.run('INSERT INTO schools (id, name, code) VALUES (?, ?, ?)', ['school-2', 'Otra', 'T2'])
    db.run('UPDATE lesson_plans SET school_id = ? WHERE id = ?', ['school-2', plan.id])
    const teacher1 = await asTeacher1()
    expect((await request(teacher1, `/api/teacher/lessons/${plan.id}`)).status).toBe(404)
    expect((await request(teacher1, '/api/teacher/lessons')).body.lessons).toEqual([])
    expect((await request(teacher1, `/api/teacher/lessons/${plan.id}/hide`, 'POST')).status).toBe(404)
  })

  test('the list holds summaries of my plans, newest first', async () => {
    const teacher1 = await asTeacher1()
    const first = await createPlan(teacher1)
    db.run('UPDATE lesson_plans SET updated_at = updated_at - 60 WHERE id = ?', [first.id])
    const second = await createPlan(teacher1)
    const { body } = await request(teacher1, '/api/teacher/lessons')
    expect(body.lessons.map((l: any) => l.id)).toEqual([second.id, first.id])
    expect(body.lessons[0].content).toBeUndefined()
    expect((await request(teacher1, `/api/teacher/lessons?classId=${IDS.class2}`)).body.lessons).toEqual([])
  })
})

describe('edits', () => {
  test('an edit needs the current revision', async () => {
    const teacher1 = await asTeacher1()
    const plan = await createPlan(teacher1)
    const content = { ...plan.content, objective: 'Resolver triángulos.' }
    const saved = await request(teacher1, `/api/teacher/lessons/${plan.id}`, 'PUT', { revision: 1, content, title: 'Triángulos' })
    expect(saved.status).toBe(200)
    expect(saved.body).toMatchObject({ revision: 2, title: 'Triángulos', content: { objective: 'Resolver triángulos.' } })

    const stale = await request(teacher1, `/api/teacher/lessons/${plan.id}`, 'PUT', { revision: 1, content: { ...content, objective: 'Otro.' } })
    expect(stale.status).toBe(409)
    expect(stale.body).toMatchObject({ errorCode: 'lesson_changed', lesson: { revision: 2, content: { objective: 'Resolver triángulos.' } } })
  })

  test('the lesson length changes together with the section minutes', async () => {
    const teacher1 = await asTeacher1()
    const plan = await createPlan(teacher1)
    const sections = { ...plan.content.sections, desarrollo: { ...plan.content.sections.desarrollo, minutes: plan.content.sections.desarrollo.minutes + 10 } }
    const longer = await request(teacher1, `/api/teacher/lessons/${plan.id}`, 'PUT', { revision: 1, minutes: 60, content: { ...plan.content, sections }, lessonDate: null })
    expect(longer.status).toBe(200)
    expect(longer.body).toMatchObject({ minutes: 60, lessonDate: null, revision: 2 })
  })

  test('the validator rejects bad content and nothing changes', async () => {
    const teacher1 = await asTeacher1()
    const plan = await createPlan(teacher1)
    const { inicio, desarrollo, cierre } = plan.content.sections
    const bad = [
      { content: { ...plan.content, version: 2 } },
      { content: { ...plan.content, sections: { inicio, desarrollo } } },
      { content: { ...plan.content, sections: { inicio, desarrollo, cierre: { ...cierre, minutes: cierre.minutes + 5 } } } },
      { content: { ...plan.content, sections: { inicio, desarrollo, cierre: { ...cierre, activities: [42] } } } },
      { content: { ...plan.content, sections: { inicio, desarrollo, cierre: { ...cierre, fuentes: [{ pagina: 'diez' }] } } } },
      { content: { ...plan.content, materials: 'Libro' } },
      { content: plan.content, minutes: 60 },
      { content: plan.content, title: '' },
      { content: plan.content, lessonDate: 'mañana' },
      { content: plan.content, revision: 'uno' },
    ]
    for (const body of bad) {
      const res = await request(teacher1, `/api/teacher/lessons/${plan.id}`, 'PUT', { revision: 1, ...body })
      expect({ status: res.status, errorCode: res.body.errorCode }).toEqual({ status: 400, errorCode: 'lesson_invalid' })
    }
    expect((await request(teacher1, `/api/teacher/lessons/${plan.id}`)).body).toEqual(plan)
  })

  test('a deleted plan is gone', async () => {
    const teacher1 = await asTeacher1()
    const plan = await createPlan(teacher1)
    expect((await request(teacher1, `/api/teacher/lessons/${plan.id}/hide`, 'POST')).body).toEqual({ id: plan.id, hidden: true })
    expect((await request(teacher1, `/api/teacher/lessons/${plan.id}`)).status).toBe(404)
    expect((await request(teacher1, `/api/teacher/lessons/${plan.id}/hide`, 'POST')).status).toBe(404)
    expect(count('lesson_plans')).toBe(0)
  })
})

describe('assistant actions', () => {
  test('the same source action creates exactly one plan', async () => {
    const calls = installRecordingAI(LESSON_PLAN_JSON)
    const owner = { sub: IDS.teacher1, schoolId: SCHOOL_ID }
    const input = triangles()
    const [first, second] = await Promise.all([
      generateLessonPlan(owner, input, { sourceActionId: 'action-1' }),
      generateLessonPlan(owner, input, { sourceActionId: 'action-1' }),
    ])
    expect(second.id).toBe(first.id)
    expect(count('lesson_plans')).toBe(1)

    // A later retry returns the saved plan without asking the model again.
    const before = calls.length
    expect((await generateLessonPlan(owner, input, { sourceActionId: 'action-1' })).id).toBe(first.id)
    expect(calls).toHaveLength(before)

    // A different action is a different plan.
    await generateLessonPlan(owner, input, { sourceActionId: 'action-2' })
    expect(count('lesson_plans')).toBe(2)
  })
})
