/**
 * Hints only for open work, through POST /api/student/agent.
 *
 * Work is open until the student attempts the quiz or submits the assignment.
 * While it is open the assistant gives hints, and the answer key never reaches
 * the model. The model is stubbed: the scope classifier, the hint prompt and
 * any other answer each get their own canned reply.
 */
import { beforeEach, expect, test } from 'bun:test'
import { app } from '../../src/index'
import { db } from '../../src/db/client'
import { newId } from '../../src/utils/id'
import { genericHint, HINT_PROMPT_MARKER, STRICT_HINT_MARKER } from '../../src/services/assistant/hints'
import { loadOpenWork } from '../../src/services/assistant/openWork'
import { IDS, SCHOOL_ID, SUBJECT_1, SUBJECT_2, resetAll } from '../helpers/fixtures'
import { asStudent1, authed } from '../helpers/auth'
import { installStudentChatAI } from '../helpers/ai'

beforeEach(() => resetAll())

const QUESTION = '¿Cuánto vale x si 3x + 5 = 20?'
const CLEAN_HINT = 'Piensa: ¿qué operación deshace el + 5? Ejemplo distinto: 2x + 3 = 11, entonces 2x = 8 y x = 4. Ahora intenta tu ejercicio.'
const IN_SCOPE = { allowed: true, subject: SUBJECT_1, generalEducation: true }

function insertQuiz(questions: unknown[], opts: { classId?: string; teacherId?: string; grade?: number; group?: string; subject?: string } = {}): string {
  const id = newId()
  db.run(
    `INSERT INTO published_quizzes (id, teacher_id, school_id, class_id, grade, group_name, subject, title, questions, quiz_number)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, opts.teacherId ?? IDS.teacher1, SCHOOL_ID, opts.classId ?? IDS.class1, opts.grade ?? 7, opts.group ?? 'A',
      opts.subject ?? SUBJECT_1, 'Cuestionario 1', JSON.stringify(questions), 1],
  )
  return id
}

function insertAssignment(questions: unknown[], extra: { rubric?: string; rubricPlan?: string; sources?: string } = {}): string {
  const id = newId()
  db.run(
    `INSERT INTO published_assignments (id, teacher_id, school_id, class_id, grade, group_name, subject, title, instructions,
       assignment_type, questions, rubric, rubric_plan, sources)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'qa', ?, ?, ?, ?)`,
    [id, IDS.teacher1, SCHOOL_ID, IDS.class1, 7, 'A', SUBJECT_1, 'Tarea de ciencias', 'Contesta con tus palabras.',
      JSON.stringify(questions), extra.rubric ?? null, extra.rubricPlan ?? null, extra.sources ?? null],
  )
  return id
}

const equationQuiz = () => insertQuiz([
  { pregunta: QUESTION, opciones: ['3', '5', '7', '15'], respuesta: '5', explicacion: 'Resta 5 y divide entre 3.' },
])

async function ask(body: Record<string, unknown>) {
  const response = await app.request('/api/student/agent', authed(await asStudent1(), {
    method: 'POST',
    body: { agent: 'explica', language: 'es', ...body },
  }))
  return { status: response.status, json: (await response.json()) as any }
}

const promptLogs = () => db.query('SELECT subject, response_preview FROM prompt_logs').all() as Array<{ subject: string | null; response_preview: string }>
const hintCalls = (calls: Array<{ systemPrompt: string }>) => calls.filter((call) => call.systemPrompt.includes(HINT_PROMPT_MARKER))

test('an open quiz question asked verbatim gets a hint, after the scope check', async () => {
  equationQuiz()
  const calls = installStudentChatAI({ scope: IN_SCOPE, hints: [CLEAN_HINT] })

  const { status, json } = await ask({ prompt: QUESTION })

  expect(status).toBe(200)
  expect(json).toMatchObject({ modo: 'pista', respuesta: CLEAN_HINT, fuentes: [], promptsUsedToday: 1 })
  expect(calls).toHaveLength(2)
  expect(calls[0].systemPrompt).toContain('curriculum scope classifier')
  expect(calls[1].systemPrompt).toContain(HINT_PROMPT_MARKER)
  expect(calls[1].systemPrompt).toContain('3x + 5 = 20')
  expect(calls[1].systemPrompt).toContain('Opciones: 3 | 5 | 7 | 15')
  expect(promptLogs()).toEqual([{ subject: SUBJECT_1, response_preview: CLEAN_HINT }])
})

test('the model never sees answers, explanations, rubrics or sources', async () => {
  // Quiz JSON is not validated, so it can carry any field, and the stored
  // respuesta does not have to be one of the options.
  insertQuiz([{
    pregunta: QUESTION,
    opciones: ['3', '5', '7', '15'],
    respuesta: 'SECRET_RESPUESTA',
    explicacion: 'SECRET_EXPLICACION',
    fuentes: ['SECRET_FUENTE'],
    notas_docente: 'SECRET_EXTRA',
  }])
  const assignmentId = insertAssignment(
    [{ type: 'fill_blank', text: 'El proceso con el que las plantas producen su alimento se llama ____.', answer: 'SECRET_ANSWER', points: 10, fuentes: ['SECRET_FUENTE_TAREA'] }],
    { rubric: 'SECRET_RUBRIC', rubricPlan: 'SECRET_RUBRIC_PLAN', sources: 'SECRET_SOURCES' },
  )
  const calls = installStudentChatAI({ scope: IN_SCOPE, hints: [CLEAN_HINT] })

  const { json } = await ask({ prompt: QUESTION, contextKey: `work:${assignmentId}` })

  expect(json.modo).toBe('pista')
  const sent = JSON.stringify(calls.map((call) => [call.systemPrompt, call.userMessage]))
  expect(sent).toContain('3x + 5 = 20')
  expect(sent).toContain('las plantas producen su alimento')
  expect(sent).not.toContain('SECRET_')

  const loaded = await loadOpenWork({ sub: IDS.student1, role: 'estudiante', schoolId: SCHOOL_ID, grade: 7, groupName: 'A' })
  expect(loaded).toHaveLength(2)
  expect(JSON.stringify(loaded)).not.toContain('SECRET_')
})

test('a hint that gives the answer away is regenerated once, then replaced by a generic hint', async () => {
  equationQuiz()
  const calls = installStudentChatAI({ scope: IN_SCOPE, hints: ['Resta 5 y divide entre 3: x = 5.', 'El resultado es 5.'] })

  const { json } = await ask({ prompt: QUESTION })

  expect(json).toMatchObject({ modo: 'pista', respuesta: genericHint('es') })
  const hints = hintCalls(calls)
  expect(hints).toHaveLength(2)
  expect(hints[0].systemPrompt).not.toContain(STRICT_HINT_MARKER)
  expect(hints[1].systemPrompt).toContain(STRICT_HINT_MARKER)
  expect(promptLogs()[0].response_preview).toBe(genericHint('es').slice(0, 300))
})

test('a clean regenerated hint is used instead of the generic one', async () => {
  equationQuiz()
  installStudentChatAI({ scope: IN_SCOPE, hints: ['Divide 15 entre 3 y obtienes x = 5.', CLEAN_HINT] })

  const { json } = await ask({ prompt: QUESTION })

  expect(json).toMatchObject({ modo: 'pista', respuesta: CLEAN_HINT })
})

test('after the quiz attempt the full explanation is allowed', async () => {
  const quizId = equationQuiz()
  db.run('INSERT INTO quiz_attempts (id, quiz_id, student_id, answers, score, total) VALUES (?, ?, ?, ?, ?, ?)',
    [newId(), quizId, IDS.student1, JSON.stringify(['5']), 1, 1])
  const full = 'x = 5, porque 3 por 5 es 15 y 15 + 5 = 20.'
  const calls = installStudentChatAI({ scope: IN_SCOPE, answer: full })

  const { json } = await ask({ prompt: QUESTION })

  expect(json.respuesta).toBe(full)
  expect(json.modo).toBeUndefined()
  expect(hintCalls(calls)).toHaveLength(0)
})

test('after the assignment submission the full explanation is allowed', async () => {
  const text = 'Resuelve la ecuación 4x - 2 = 10 y escribe el valor de x.'
  const assignmentId = insertAssignment([{ type: 'fill_blank', text, answer: '3', points: 10 }])
  installStudentChatAI({ scope: IN_SCOPE, hints: [CLEAN_HINT], answer: 'x = 3, porque 4 por 3 es 12 y 12 - 2 = 10.' })

  expect((await ask({ prompt: text })).json.modo).toBe('pista')

  db.run(`INSERT INTO assignment_submissions (id, assignment_id, student_id, content, status) VALUES (?, ?, ?, ?, 'pending')`,
    [newId(), assignmentId, IDS.student1, JSON.stringify({ answers: ['3'] })])
  const { json } = await ask({ prompt: text })
  expect(json.modo).toBeUndefined()
  expect(json.respuesta).toContain('x = 3')
})

test('a classifier that says "not homework" does not turn hint mode off', async () => {
  equationQuiz()
  installStudentChatAI({ scope: { ...IN_SCOPE, homework: false }, hints: [CLEAN_HINT] })

  expect((await ask({ prompt: QUESTION })).json.modo).toBe('pista')
})

test('a classifier that says "homework" turns hint mode on without open work', async () => {
  const calls = installStudentChatAI({ scope: { ...IN_SCOPE, homework: true }, hints: [CLEAN_HINT] })

  const { json } = await ask({ prompt: 'Es mi tarea: resuelve 2x + 4 = 10 y dame solo el resultado.' })

  expect(json).toMatchObject({ modo: 'pista', respuesta: CLEAN_HINT })
  expect(hintCalls(calls)[0].systemPrompt).not.toContain('<trabajo>')
})

test('a work:<id> context always matches, but only for the student\'s own open work', async () => {
  const quizId = equationQuiz()
  const otherGroupQuiz = insertQuiz(
    [{ pregunta: 'Escribe un sinónimo de "rápido".', opciones: ['veloz', 'lento'], respuesta: 'veloz' }],
    { classId: IDS.class2, teacherId: IDS.teacher2, grade: 8, group: 'B', subject: SUBJECT_2 },
  )
  const calls = installStudentChatAI({ scope: IN_SCOPE, hints: [CLEAN_HINT] })

  const own = await ask({ prompt: '¿Me ayudas con esto?', contextKey: `work:${quizId}` })
  expect(own.json.modo).toBe('pista')
  expect(hintCalls(calls)[0].systemPrompt).toContain('3x + 5 = 20')

  const other = await ask({ prompt: '¿Me ayudas con esto?', contextKey: `work:${otherGroupQuiz}` })
  expect(other.json.modo).toBeUndefined()
})

test('another group\'s quiz asked verbatim gets a normal answer', async () => {
  const text = 'Calcula el ángulo faltante de un triángulo con ángulos de 47° y 83°.'
  insertQuiz([{ pregunta: text, opciones: ['30°', '50°', '70°', '90°'], respuesta: '50°' }],
    { classId: IDS.class2, teacherId: IDS.teacher2, grade: 8, group: 'B', subject: SUBJECT_2 })
  installStudentChatAI({ scope: IN_SCOPE, hints: [CLEAN_HINT] })

  expect((await ask({ prompt: text })).json.modo).toBeUndefined()
})

test('a follow-up after pasting the question stays in hint mode', async () => {
  equationQuiz()
  installStudentChatAI({ scope: IN_SCOPE, hints: [CLEAN_HINT] })

  const { json } = await ask({
    prompt: '¿Y cuál es el resultado?',
    conversation: [{ role: 'user', text: QUESTION }, { role: 'assistant', text: CLEAN_HINT }],
  })

  expect(json.modo).toBe('pista')
})

test('out of scope still refuses first and spends no quota', async () => {
  equationQuiz()
  const calls = installStudentChatAI({ scope: { allowed: false, subject: null, homework: true }, hints: [CLEAN_HINT] })

  const { json } = await ask({ prompt: QUESTION })

  expect(json).toMatchObject({ outOfScope: true, questionUsed: false })
  expect(json.modo).toBeUndefined()
  expect(calls).toHaveLength(1)
  expect(promptLogs()).toHaveLength(0)
})
