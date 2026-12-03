/**
 * Mi estudio through /api/student/study: generation, the daily quota, privacy and edits.
 *
 * The model is stubbed. Practice quizzes use the default quiz lines, and flashcards and
 * study plans get canned JSON by prompt marker. Every other prompt gets the default reply.
 */
import { beforeEach, describe, expect, test } from 'bun:test'
import { app } from '../../src/index'
import { db } from '../../src/db/client'
import { newId } from '../../src/utils/id'
import { setAIHandler, type AICallOptions } from '../../src/services/openai'
import { __resetDraftStemCache } from '../../src/services/quizGeneration'
import { duplicateSignature } from '../../src/services/quizPipeline'
import { FLASHCARDS_MARKER, STUDY_PLAN_MARKER, createStudyItem } from '../../src/services/studyItems'
import { IDS, SCHOOL_ID, SUBJECT_1, SUBJECT_2, resetAll, seedCurriculum } from '../helpers/fixtures'
import { asStudent1, asStudent2, asTeacher1, authed } from '../helpers/auth'
import { defaultReply, installFailingAI } from '../helpers/ai'
import type { StudyItem } from '@shared/study/studyContract'

const STUDENT1 = { sub: IDS.student1, role: 'estudiante' as const, schoolId: SCHOOL_ID, grade: 7, groupName: 'A' }

const FLASHCARDS_JSON = JSON.stringify({
  titulo: 'Ángulos del triángulo',
  tarjetas: [
    { frente: '¿Qué es un triángulo rectángulo?', reverso: 'El que tiene un ángulo de 90 grados.', fuentes: ['F1'] },
    { frente: '¿Qué dice la desigualdad del triángulo?', reverso: 'La suma de dos lados es mayor que el tercero.', fuentes: ['F1', 'F99'] },
    { frente: '¿Cuál es la suma de los ángulos interiores de un triángulo?', reverso: '180 grados.', fuentes: ['F1'] },
    { frente: 'Tarjeta sin fuente', reverso: 'Inventada.', fuentes: ['F42'] },
  ],
})

const PLAN_JSON = JSON.stringify({
  titulo: 'Repaso de triángulos',
  meta: 'Resolver problemas de ángulos sin ayuda',
  dias: [
    { dia: 1, tareas: [{ texto: 'Lee la sección y anota las ideas clave', ref: 'S1' }, { texto: 'Empieza la tarea', ref: 'W1' }] },
    { dia: 2, tareas: [{ texto: 'Repasa con un compañero', ref: 'Z9' }, { texto: 'Haz el cuestionario', ref: 'W2' }] },
    { dia: 3, tareas: [] },
  ],
})

let calls: AICallOptions[] = []

/** Canned flashcards and plans by marker; everything else gets the default reply. */
function installStudyAI(replies: { flashcards?: string; plan?: string } = {}) {
  calls = []
  setAIHandler(async opts => {
    calls.push(opts)
    const text = opts.systemPrompt.includes(FLASHCARDS_MARKER) ? replies.flashcards ?? FLASHCARDS_JSON
      : opts.systemPrompt.includes(STUDY_PLAN_MARKER) ? replies.plan ?? PLAN_JSON
        : defaultReply(opts)
    return { text, tokensUsed: 10, fromCache: false }
  })
}

const sectionId = (name: string) => (db.query('SELECT id FROM toc_items WHERE unit_name = ?').get(name) as { id: string }).id
const promptLogs = () => db.query('SELECT agent, subject, prompt, response_preview FROM prompt_logs').all() as any[]
const itemCount = () => (db.query('SELECT COUNT(*) AS n FROM student_study_items').get() as { n: number }).n

async function call(token: string, method: string, path: string, body?: unknown) {
  const response = await app.request(`/api/student${path}`, authed(token, { method, body }))
  return { status: response.status, json: (await response.json()) as any }
}

async function create(body: Record<string, unknown>, token?: string) {
  return call(token ?? await asStudent1(), 'POST', '/study', { subject: SUBJECT_1, ...body })
}

function insertOpenQuiz(stems: string[]): string {
  const id = newId()
  db.run(`INSERT INTO published_quizzes (id, teacher_id, school_id, class_id, grade, group_name, subject, title, questions, quiz_number)
    VALUES (?, ?, ?, ?, 7, 'A', ?, ?, ?, 1)`,
  [id, IDS.teacher1, SCHOOL_ID, IDS.class1, SUBJECT_1, 'Cuestionario de triángulos',
    JSON.stringify(stems.map(pregunta => ({ pregunta, opciones: ['1', '2'], respuesta: 'RESPUESTA-SECRETA', explicacion: 'EXPLICACION-SECRETA' })))])
  return id
}

function insertOpenAssignment(dueAt: number | null): string {
  const id = newId()
  db.run(`INSERT INTO published_assignments (id, teacher_id, school_id, class_id, grade, group_name, subject, title, instructions,
      assignment_type, questions, due_at)
    VALUES (?, ?, ?, ?, 7, 'A', ?, ?, ?, 'qa', ?, ?)`,
  [id, IDS.teacher1, SCHOOL_ID, IDS.class1, SUBJECT_1, 'Tarea de ángulos', 'INSTRUCCIONES-SECRETAS',
    JSON.stringify([{ text: 'PREGUNTA-SECRETA', points: 10, answer: 'RESPUESTA-SECRETA' }]), dueAt])
  return id
}

beforeEach(() => {
  resetAll()
  seedCurriculum()
  installStudyAI()
})

describe('practice quizzes', () => {
  test('are generated from the book, saved for the student and cost one prompt', async () => {
    const { status, json } = await create({ kind: 'practice_quiz', sectionId: sectionId('Triángulos y ángulos') })

    expect(status).toBe(201)
    expect(json.promptsUsedToday).toBe(1)
    const item = json.item as StudyItem
    expect(item).toMatchObject({ kind: 'practice_quiz', subject: SUBJECT_1, sectionId: sectionId('Triángulos y ángulos'), revision: 1, lastAttempt: null })
    if (item.kind !== 'practice_quiz') throw new Error('kind')
    expect(item.content.questions).toHaveLength(5)
    for (const q of item.content.questions) {
      expect(q.options).toContain(q.answer)
      expect(q.sources[0]).toMatchObject({ materia: SUBJECT_1 })
    }
    // Teachers keep seeing the request in Monitor, as a planifica prompt, but never the item.
    expect(promptLogs()).toEqual([{ agent: 'planifica', subject: SUBJECT_1, prompt: 'Cuestionario de práctica: Triángulos y ángulos', response_preview: '' }])
  })

  test('never reproduce a question from open work', async () => {
    const sameText = '¿Cuál es la suma de los ángulos interiores de un triángulo?'
    const sameNumbers = 'Un triángulo tiene ángulos de 47° y 83°. ¿Cuánto mide el tercero?'
    const quizId = insertOpenQuiz([sameText, sameNumbers])

    const { status, json } = await create({ kind: 'practice_quiz', topic: 'Triángulos y ángulos' })

    expect(status).toBe(201)
    const stems = (json.item.content.questions as Array<{ question: string }>).map(q => q.question)
    expect(stems.length).toBeGreaterThan(0)
    expect(stems).not.toContain(sameText)
    expect(stems.map(duplicateSignature)).not.toContain(duplicateSignature(sameNumbers))
    // The stems reach the quiz generator as avoidStems; the answer key never does.
    const quizPrompt = calls.find(c => c.systemPrompt.includes('NO REPITAS ESTAS PREGUNTAS'))!.systemPrompt
    expect(quizPrompt).toContain(sameText)
    expect(JSON.stringify(calls)).not.toContain('RESPUESTA-SECRETA')

    // Once the student has attempted that quiz it is no longer open, and the questions may come back.
    db.run(`INSERT INTO quiz_attempts (id, quiz_id, student_id, answers, score, total) VALUES (?, ?, ?, '[]', 0, 2)`, [newId(), quizId, IDS.student1])
    __resetDraftStemCache()
    const after = await create({ kind: 'practice_quiz', topic: 'Triángulos y ángulos' })
    expect((after.json.item.content.questions as Array<{ question: string }>).map(q => q.question)).toContain(sameText)
  })

  test('that would only repeat open work fail and give the prompt back', async () => {
    const all = defaultReply({ systemPrompt: 'generador de exámenes', userMessage: '' }).split('\n').map(line => line.split('|')[0]!)
    insertOpenQuiz(all)

    const { status, json } = await create({ kind: 'practice_quiz', topic: 'Triángulos y ángulos' })

    expect(status).toBe(422)
    expect(json.error).toBeTruthy()
    expect(promptLogs()).toEqual([])
    expect(itemCount()).toBe(0)
  })
})

describe('flashcards', () => {
  test('cite only the passages offered and skip open work', async () => {
    insertOpenQuiz(['¿Cuál es la suma de los ángulos interiores de un triángulo?'])

    const { status, json } = await create({ kind: 'flashcards', sectionId: sectionId('Triángulos y ángulos') })

    expect(status).toBe(201)
    expect(json.item.title).toBe('Ángulos del triángulo')
    const fronts = json.item.content.cards.map((c: any) => c.front)
    expect(fronts).toEqual(['¿Qué es un triángulo rectángulo?', '¿Qué dice la desigualdad del triángulo?', 'Tarjeta sin fuente'])
    expect(json.item.content.cards[0].sources).toHaveLength(1)
    expect(json.item.content.cards[0].sources[0]).toMatchObject({ materia: SUBJECT_1, pagina: 45 })
    expect(json.item.content.cards[1].sources).toHaveLength(1)
    expect(json.item.content.cards[2].sources).toEqual([])
    expect(promptLogs()[0].prompt).toBe('Tarjetas de repaso: Triángulos y ángulos')
  })

  test('a topic outside the book index is refused and the prompt is given back', async () => {
    const { status, json } = await create({ kind: 'flashcards', topic: 'Criptomonedas modernas' })
    expect(status).toBe(422)
    expect(json.errorCode).toBe('book_topic_not_in_index')
    expect(calls).toHaveLength(0)
    expect(promptLogs()).toEqual([])
  })
})

describe('study plans', () => {
  test('use the table of contents and only titles and due dates from open work', async () => {
    const dueAt = Math.floor(Date.now() / 1000) + 3 * 86_400
    const assignmentId = insertOpenAssignment(dueAt)
    const quizId = insertOpenQuiz(['PREGUNTA-DEL-CUESTIONARIO'])
    const section = sectionId('Triángulos y ángulos')

    const { status, json } = await create({ kind: 'study_plan', sectionId: section })

    expect(status).toBe(201)
    const item = json.item as StudyItem
    if (item.kind !== 'study_plan') throw new Error('kind')
    expect(item.title).toBe('Repaso de triángulos')
    expect(item.content.goal).toBe('Resolver problemas de ángulos sin ayuda')
    // The empty third day is dropped; dates come from the server.
    expect(item.content.days.map(d => d.day)).toEqual([1, 2])
    for (const day of item.content.days) expect(day.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    const [first, second] = item.content.days
    expect(first!.tasks[0]).toEqual({ text: 'Lee la sección y anota las ideas clave', done: false, link: { type: 'textbook_section', subject: SUBJECT_1, id: section, title: 'Triángulos y ángulos' } })
    expect(first!.tasks[1]).toEqual({ text: 'Empieza la tarea', done: false, link: { type: 'student_work', kind: 'assignment', id: assignmentId, title: 'Tarea de ángulos', dueAt } })
    expect(second!.tasks[0]).toEqual({ text: 'Repasa con un compañero', done: false })
    expect(second!.tasks[1]!.link).toMatchObject({ type: 'student_work', kind: 'quiz', id: quizId, dueAt: null })

    // The model saw the titles and the due date, and nothing else of the open work.
    const prompt = calls.find(c => c.systemPrompt.includes(STUDY_PLAN_MARKER))!.systemPrompt
    expect(prompt).toContain('Tarea de ángulos')
    expect(prompt).toContain('Cuestionario de triángulos')
    expect(prompt).toContain('entrega')
    for (const secret of ['INSTRUCCIONES-SECRETAS', 'PREGUNTA-SECRETA', 'RESPUESTA-SECRETA', 'PREGUNTA-DEL-CUESTIONARIO', 'EXPLICACION-SECRETA']) {
      expect(JSON.stringify(calls)).not.toContain(secret)
    }
  })

  test('a plan for the whole subject ("mi examen de matemáticas") is not refused as off the index', async () => {
    // The real model passed "examen de matemáticas" as the topic, which matches no index entry.
    const { status, json } = await create({ kind: 'study_plan', topic: 'examen de matemáticas' })
    expect(status).toBe(201)
    expect(json.item.kind).toBe('study_plan')
    // Other study tools still need a topic from the book.
    expect((await create({ kind: 'flashcards', topic: 'examen de matemáticas' })).json.errorCode).toBe('book_topic_not_in_index')
  })

  test('a plan with no tasks after one retry fails and gives the prompt back', async () => {
    installStudyAI({ plan: '{"dias": []}' })
    const { status, json } = await create({ kind: 'study_plan', sectionId: sectionId('Fracciones') })
    expect(status).toBe(422)
    expect(json.errorCode).toBe('study_generation_failed')
    expect(calls.filter(c => c.systemPrompt.includes(STUDY_PLAN_MARKER))).toHaveLength(2)
    expect(promptLogs()).toEqual([])
  })
})

describe('the daily quota', () => {
  test('is reserved before generation and refunded when the model fails', async () => {
    installFailingAI()
    const { status, json } = await create({ kind: 'flashcards', sectionId: sectionId('Fracciones') })
    expect(status).toBe(500)
    expect(json.errorCode).toBe('study_generation_failed')
    expect(promptLogs()).toEqual([])
    expect(itemCount()).toBe(0)
  })

  test('is shared with the chat agents, so Mi estudio cannot get around it', async () => {
    db.run('INSERT INTO prompt_limits (id, school_id, student_id, daily_limit, busca_daily_limit, is_enabled) VALUES (?, ?, ?, 1, 1, 1)',
      ['limit-student1', SCHOOL_ID, IDS.student1])

    expect((await create({ kind: 'flashcards', sectionId: sectionId('Fracciones') })).status).toBe(201)
    const before = calls.length
    const second = await create({ kind: 'flashcards', sectionId: sectionId('Fracciones') })
    expect(second.status).toBe(429)
    expect(second.json.limitReached).toBe(true)
    expect(calls).toHaveLength(before)

    const agent = await call(await asStudent1(), 'POST', '/agent', { agent: 'explica', prompt: '¿Qué es un triángulo?' })
    expect(agent.status).toBe(429)
    expect(promptLogs()).toHaveLength(1)
  })

  test('is not touched by requests that fail validation', async () => {
    expect((await create({ kind: 'mapa', sectionId: sectionId('Fracciones') })).status).toBe(400)
    expect((await create({ kind: 'flashcards', subject: SUBJECT_2, topic: 'Lectura' })).status).toBe(404)
    expect((await create({ kind: 'flashcards', sectionId: 'otra-seccion' })).status).toBe(404)
    expect((await create({ kind: 'flashcards' })).json.errorCode).toBe('study_topic_required')
    expect(promptLogs()).toEqual([])
    expect(calls).toHaveLength(0)
  })

  test('a teacher who turned AI off blocks generation', async () => {
    db.run('INSERT INTO prompt_limits (id, school_id, student_id, daily_limit, busca_daily_limit, is_enabled) VALUES (?, ?, ?, 30, 10, 0)',
      ['off-student1', SCHOOL_ID, IDS.student1])
    expect((await create({ kind: 'flashcards', sectionId: sectionId('Fracciones') })).status).toBe(403)
    expect(promptLogs()).toEqual([])
  })
})

describe('saved items', () => {
  async function savedCards() {
    const { json } = await create({ kind: 'flashcards', sectionId: sectionId('Triángulos y ángulos') })
    return json.item as StudyItem
  }

  test('are private: another student gets 404 and a teacher gets 403', async () => {
    const item = await savedCards()
    const other = await asStudent2()
    expect((await call(other, 'GET', '/study')).json.items).toEqual([])
    expect((await call(other, 'GET', `/study/${item.id}`)).status).toBe(404)
    expect((await call(other, 'PUT', `/study/${item.id}`, { revision: 1, content: item.content })).status).toBe(404)
    expect((await call(other, 'POST', `/study/${item.id}/attempt`, { known: [0] })).status).toBe(404)
    expect((await call(other, 'POST', `/study/${item.id}/hide`)).status).toBe(404)
    expect((await call(await asStudent1(), 'GET', `/study/${item.id}`)).status).toBe(200)

    const teacher = await asTeacher1()
    expect((await call(teacher, 'GET', '/study')).status).toBe(403)
    expect((await call(teacher, 'GET', `/study/${item.id}`)).status).toBe(403)
    expect((await call(teacher, 'POST', '/study', { kind: 'flashcards', subject: SUBJECT_1, topic: 'Fracciones' })).status).toBe(403)
    expect(itemCount()).toBe(1)
  })

  test('list without content, newest first, with their size', async () => {
    const first = await savedCards()
    // Both are saved within the same second; make the first one older.
    db.run('UPDATE student_study_items SET updated_at = updated_at - 60 WHERE id = ?', [first.id])
    const plan = (await create({ kind: 'study_plan', sectionId: sectionId('Fracciones') })).json.item as StudyItem
    const { json } = await call(await asStudent1(), 'GET', '/study')
    expect(json.items.map((i: any) => i.id)).toEqual([plan.id, first.id])
    expect(json.items[1]).toMatchObject({ kind: 'flashcards', size: 4, title: 'Ángulos del triángulo' })
    expect(json.items[1].content).toBeUndefined()
    expect((await call(await asStudent1(), 'GET', `/study?subject=${encodeURIComponent(SUBJECT_2)}`)).json.items).toEqual([])
  })

  test('edits need the current revision; a stale one gets 409 with the saved item', async () => {
    const item = await savedCards()
    const token = await asStudent1()
    if (item.kind !== 'flashcards') throw new Error('kind')
    const content = { ...item.content, cards: item.content.cards.slice(0, 1) }

    const saved = await call(token, 'PUT', `/study/${item.id}`, { revision: 1, content, title: 'Mis tarjetas' })
    expect(saved.status).toBe(200)
    expect(saved.json).toMatchObject({ revision: 2, title: 'Mis tarjetas' })
    expect(saved.json.content.cards).toHaveLength(1)

    const stale = await call(token, 'PUT', `/study/${item.id}`, { revision: 1, content: item.content })
    expect(stale.status).toBe(409)
    expect(stale.json.errorCode).toBe('study_changed')
    expect(stale.json.item).toMatchObject({ revision: 2, title: 'Mis tarjetas' })
  })

  test('edits are validated against the item kind', async () => {
    const item = await savedCards()
    const token = await asStudent1()
    const bad = [
      { revision: 1, content: { version: 1, topic: '', cards: [] } },
      { revision: 1, content: { version: 1, topic: '', cards: [{ front: '', back: 'x', sources: [] }] } },
      { revision: 1, content: { version: 1, goal: 'Meta', days: [{ day: 1, date: null, tasks: [{ text: 'x', done: false }] }] } },
      { content: item.content },
      { revision: 1, content: item.content, title: '' },
    ]
    for (const body of bad) {
      const { status, json } = await call(token, 'PUT', `/study/${item.id}`, body)
      expect(status).toBe(400)
      expect(json.errorCode).toBe('study_invalid')
    }
    expect((await call(token, 'GET', `/study/${item.id}`)).json.revision).toBe(1)
  })

  test('a study plan checklist saves done tasks', async () => {
    const plan = (await create({ kind: 'study_plan', sectionId: sectionId('Triángulos y ángulos') })).json.item as StudyItem
    if (plan.kind !== 'study_plan') throw new Error('kind')
    const content = structuredClone(plan.content)
    content.days[0]!.tasks[0]!.done = true
    const { status, json } = await call(await asStudent1(), 'PUT', `/study/${plan.id}`, { revision: plan.revision, content })
    expect(status).toBe(200)
    expect(json.content.days[0].tasks[0].done).toBe(true)
  })

  test('attempts store the last score', async () => {
    const quiz = (await create({ kind: 'practice_quiz', sectionId: sectionId('Triángulos y ángulos') })).json.item as StudyItem
    if (quiz.kind !== 'practice_quiz') throw new Error('kind')
    const token = await asStudent1()
    const answers = quiz.content.questions.map((q, i) => (i === 0 ? q.options.find(o => o !== q.answer)! : q.answer))

    const { status, json } = await call(token, 'POST', `/study/${quiz.id}/attempt`, { answers })
    expect(status).toBe(200)
    expect(json.lastAttempt).toMatchObject({ score: answers.length - 1, total: answers.length, answers })
    expect(json.revision).toBe(quiz.revision)

    const again = await call(token, 'POST', `/study/${quiz.id}/attempt`, { answers: quiz.content.questions.map(q => q.answer) })
    expect(again.json.lastAttempt).toMatchObject({ score: answers.length, total: answers.length })
    expect((await call(token, 'POST', `/study/${quiz.id}/attempt`, { answers: [] })).json.errorCode).toBe('study_attempt_invalid')

    const plan = (await create({ kind: 'study_plan', sectionId: sectionId('Fracciones') })).json.item as StudyItem
    expect((await call(token, 'POST', `/study/${plan.id}/attempt`, {})).json.errorCode).toBe('study_attempt_unsupported')
  })

  test('can be deleted by their owner', async () => {
    const item = await savedCards()
    const token = await asStudent1()
    expect((await call(token, 'POST', `/study/${item.id}/hide`)).json).toEqual({ id: item.id, hidden: true })
    expect((await call(token, 'GET', `/study/${item.id}`)).status).toBe(404)
  })
})

describe('createStudyItem for the assistant', () => {
  test('the same sourceActionId creates exactly one item, even at the same time', async () => {
    const input = { kind: 'flashcards', subject: SUBJECT_1, sectionId: sectionId('Triángulos y ángulos') }
    const [a, b] = await Promise.all([
      createStudyItem(STUDENT1, input, { sourceActionId: 'action-1' }),
      createStudyItem(STUDENT1, input, { sourceActionId: 'action-1' }),
    ])
    expect(a.id).toBe(b.id)
    expect(itemCount()).toBe(1)

    const before = calls.length
    const again = await createStudyItem(STUDENT1, input, { sourceActionId: 'action-1' })
    expect(again.id).toBe(a.id)
    expect(calls).toHaveLength(before)

    expect((await createStudyItem(STUDENT1, input, { sourceActionId: 'action-2' })).id).not.toBe(a.id)
    expect(itemCount()).toBe(2)
  })
})
