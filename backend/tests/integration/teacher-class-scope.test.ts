/**
 * Teacher class lookups are scoped to the teacher's own school, quiz generation
 * takes the class instead of a free grade and subject, and quiz publishing only
 * stores well formed questions.
 */
import { beforeEach, describe, expect, test } from 'bun:test'
import { app } from '../../src/index'
import { db } from '../../src/db/client'
import { installDefaultAI, installRecordingAI } from '../helpers/ai'
import { IDS, SUBJECT_1, resetAll, seedCurriculum } from '../helpers/fixtures'
import { asTeacher1, asTeacher2, authed } from '../helpers/auth'

const OTHER_SCHOOL_CLASS = 'class-other-school'

const QUESTION = { pregunta: '¿Cuánto suman los ángulos de un triángulo?', opciones: ['90°', '180°', '270°', '360°'], respuesta: '180°', explicacion: 'Siempre suman 180°.' }

function seedOtherSchoolClass() {
  db.run('INSERT INTO schools (id, name, code) VALUES (?, ?, ?)', ['school-2', 'Otra escuela', 'TEST002'])
  // A row that should never exist, but would let teacher1 reach another school if only teacher_id were checked.
  db.run(
    'INSERT INTO classes (id, teacher_id, school_id, grade, group_name, subject) VALUES (?, ?, ?, ?, ?, ?)',
    [OTHER_SCHOOL_CLASS, IDS.teacher1, 'school-2', 7, 'A', SUBJECT_1],
  )
}

async function post(token: string, path: string, body: unknown) {
  return app.request(path, authed(token, { method: 'POST', body }))
}

const publishedQuizCount = () => (db.query('SELECT COUNT(*) AS n FROM published_quizzes').get() as { n: number }).n

beforeEach(() => {
  resetAll()
  seedCurriculum()
  installDefaultAI()
})

describe('class lookups stay inside the teacher\'s school', () => {
  test('a class in another school is not found anywhere, and no AI runs', async () => {
    seedOtherSchoolClass()
    const calls = installRecordingAI('')
    const token = await asTeacher1()
    const responses = [
      await post(token, '/api/teacher/quiz', { classId: OTHER_SCHOOL_CLASS, topic: 'Triángulos y ángulos', questions: 3 }),
      await post(token, '/api/teacher/quizzes/publish', { classId: OTHER_SCHOOL_CLASS, questions: [QUESTION] }),
      await post(token, '/api/teacher/assignments/generate', { classId: OTHER_SCHOOL_CLASS, prompt: 'Practicar triángulos' }),
      await post(token, '/api/teacher/assignments', { classId: OTHER_SCHOOL_CLASS, instructions: 'Resuelve', questions: [{ text: '¿Qué es un ángulo?', points: 5 }] }),
      await app.request(`/api/teacher/curriculum?classId=${OTHER_SCHOOL_CLASS}`, authed(token)),
      await app.request(`/api/teacher/class-notes/${OTHER_SCHOOL_CLASS}`, authed(token)),
    ]
    expect(responses.map(res => res.status)).toEqual([404, 404, 404, 404, 404, 404])
    expect(calls).toHaveLength(0)
    expect(publishedQuizCount()).toBe(0)
  })

  test('quiz generation rejects another teacher\'s class before calling the AI', async () => {
    const calls = installRecordingAI('')
    const res = await post(await asTeacher2(), '/api/teacher/quiz', { classId: IDS.class1, topic: 'Triángulos y ángulos', questions: 3 })
    expect(res.status).toBe(404)
    expect(calls).toHaveLength(0)
  })

  test('quiz generation takes grade and subject from the class', async () => {
    const res = await post(await asTeacher1(), '/api/teacher/quiz', { classId: IDS.class1, topic: 'Triángulos y ángulos', questions: 3, grade: 9, subject: 'Lenguajes' })
    expect(res.status).toBe(200)
    const result = await res.json() as { grade: number; subject: string; questions: unknown[] }
    expect(result.grade).toBe(7)
    expect(result.subject).toBe(SUBJECT_1)
    expect(result.questions.length).toBeGreaterThan(0)
  })
})

describe('quiz publishing checks the questions', () => {
  const invalid: Array<[string, unknown]> = [
    ['answer is not an option', [{ ...QUESTION, respuesta: '45°' }]],
    ['repeated options', [{ ...QUESTION, opciones: ['180°', '180° ', '90°'] }]],
    ['a single option', [{ ...QUESTION, opciones: ['180°'] }]],
    ['empty question', [{ ...QUESTION, pregunta: '   ' }]],
    ['options are not text', [{ ...QUESTION, opciones: [180, 90] }]],
    ['too many questions', Array.from({ length: 31 }, () => QUESTION)],
    ['not an object', ['¿Cuánto es 2 + 2?']],
  ]
  for (const [name, questions] of invalid) {
    test(`rejects ${name} and stores nothing`, async () => {
      const res = await post(await asTeacher1(), '/api/teacher/quizzes/publish', { classId: IDS.class1, questions })
      expect(res.status).toBe(400)
      expect((await res.json() as { errorCode: string }).errorCode).toBe('quiz_questions_invalid')
      expect(publishedQuizCount()).toBe(0)
    })
  }

  test('stores trimmed questions, the exact option as the answer, and no extra fields', async () => {
    const res = await post(await asTeacher1(), '/api/teacher/quizzes/publish', {
      classId: IDS.class1,
      questions: [{ ...QUESTION, pregunta: `  ${QUESTION.pregunta}  `, respuesta: ' 180° ', note: 'not stored' }, { pregunta: '¿2 + 2?', opciones: ['3', '4'], respuesta: '4' }],
    })
    expect(res.status).toBe(201)
    const { id } = await res.json() as { id: string }
    const row = db.query('SELECT questions FROM published_quizzes WHERE id = ?').get(id) as { questions: string }
    expect(JSON.parse(row.questions)).toEqual([QUESTION, { pregunta: '¿2 + 2?', opciones: ['3', '4'], respuesta: '4', explicacion: '' }])
  })
})
