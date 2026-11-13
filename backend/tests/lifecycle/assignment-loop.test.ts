/**
 * TASK-07 — the full assignment loop.
 *
 * teacher creates → publishes → student sees it → submits → AI drafts a grade
 * → teacher reviews → publishes → student sees score AND feedback.
 *
 * Before the fix this broke at the last step: auto-grading wrote `ai_score` /
 * `ai_feedback` while every read path returned `score` / `feedback`, so a grade
 * that had been computed, stored and flagged released rendered as null.
 */
import { describe, expect, test, beforeEach } from 'bun:test'
import { app } from '../../src/index'
import { db } from '../../src/db/client'
import { installDefaultAI, installFailingAI, installFixedAI } from '../helpers/ai'
import { resetAll, IDS } from '../helpers/fixtures'
import { asStudent1, asStudent2, asStudent3, asTeacher1, authed } from '../helpers/auth'

const RUBRIC = 'Cada respuesta correcta vale 10 puntos. Penaliza la falta de procedimiento.'

/** `Response.json()` is typed `unknown`; tests assert on shapes they control. */
async function body<T = any>(res: Response): Promise<T> {
  return (await res.json()) as T
}

beforeEach(() => {
  resetAll()
  installDefaultAI()
})

/** Teacher publishes a two-question assignment to 7/A. */
async function publishAssignment(extra: Record<string, unknown> = {}): Promise<string> {
  const token = await asTeacher1()
  const res = await app.request(
    '/api/teacher/assignments',
    authed(token, {
      method: 'POST',
      body: {
        classId: IDS.class1,
        assignmentType: 'qa',
        title: 'Tarea de triángulos',
        instructions: 'Resuelve los problemas mostrando tu procedimiento.',
        questions: [
          { text: 'Calcula el ángulo faltante si los otros miden 47° y 83°.', points: 10 },
          { text: 'Explica si un triángulo de lados 3, 4 y 8 puede existir.', points: 10 },
        ],
        maxScore: 20,
        rubric: RUBRIC,
        ...extra,
      },
    }),
  )
  expect(res.status).toBe(201)
  return (await body(res)).id as string
}

async function submitAs(token: string, assignmentId: string) {
  return app.request(
    `/api/student/assignments/${assignmentId}/submit`,
    authed(token, {
      method: 'POST',
      body: { answers: ['El ángulo mide 50°, porque 180 − 47 − 83 = 50.', 'No puede existir: 3 + 4 < 8.'] },
    }),
  )
}

function submissionRow(assignmentId: string, studentId: string) {
  return db
    .query(
      `SELECT status, released, score, feedback, ai_score, ai_feedback, grading_method, grading_error
       FROM assignment_submissions WHERE assignment_id = ? AND student_id = ?`,
    )
    .get(assignmentId, studentId) as any
}

describe('assignment lifecycle', () => {
  test('teacher → student → AI draft → teacher review → student sees the grade', async () => {
    const assignmentId = await publishAssignment()

    // 1. The student sees the assignment in their work list.
    const work = await app.request('/api/student/work', authed(await asStudent1()))
    expect(work.status).toBe(200)
    const workBody = await body(work)
    expect(workBody.assignments.map((a: any) => a.id)).toContain(assignmentId)

    // 2. The student submits.
    const submit = await submitAs(await asStudent1(), assignmentId)
    expect(submit.status).toBe(201)

    // 3. The AI drafted a grade, but it is NOT released to the student yet.
    const row = submissionRow(assignmentId, IDS.student1)
    expect(row.status).toBe('graded')
    expect(row.ai_score).toBe(17)
    expect(row.grading_method).toBe('ai')
    expect(row.released).toBe(0)

    // 4. The student is told the truth: a review is pending, no score shown.
    const beforeRelease = await app.request(
      `/api/student/assignments/${assignmentId}`,
      authed(await asStudent1()),
    )
    const before = await body(beforeRelease)
    expect(before.score).toBeNull()
    expect(before.grade_pending).toBe(true)

    // 5. The teacher sees exactly one submission awaiting review.
    const list = await app.request('/api/teacher/assignments', authed(await asTeacher1()))
    const listed = (await body(list)).find((a: any) => a.id === assignmentId)
    expect(listed.pending_count).toBe(1)

    // 6. The teacher publishes the drafted grades.
    const publish = await app.request(
      `/api/teacher/assignments/${assignmentId}/publish-all`,
      authed(await asTeacher1(), { method: 'POST', body: {} }),
    )
    expect(publish.status).toBe(200)
    expect((await body(publish)).published).toBe(1)

    // 7. The student now sees the score AND the feedback. This is the fix.
    const afterRelease = await app.request(
      `/api/student/assignments/${assignmentId}`,
      authed(await asStudent1()),
    )
    const after = await body(afterRelease)
    expect(after.score).toBe(17)
    expect(after.feedback).toBeTruthy()
    expect(after.grade_pending).toBe(false)

    // 8. And it is visible in the work list too, not just the detail screen.
    const work2 = await app.request('/api/student/work', authed(await asStudent1()))
    const listedWork = (await body(work2)).assignments.find((a: any) => a.id === assignmentId)
    expect(listedWork.score).toBe(17)
  })

  test('auto_release cannot bypass teacher review', async () => {
    const assignmentId = await publishAssignment({ autoRelease: true })
    const submit = await submitAs(await asStudent1(), assignmentId)
    expect(submit.status).toBe(201)
    const row = submissionRow(assignmentId, IDS.student1)
    expect(row.released).toBe(0)
    expect(row.score).toBeNull()
    const detail = await app.request(`/api/student/assignments/${assignmentId}`, authed(await asStudent1()))
    const result = await body(detail)
    expect(result.score).toBeNull()
    expect(result.grade_pending).toBe(true)
  })

  test('the teacher rubric reaches the grader, not a hardcoded default', async () => {
    const { installRecordingAI } = await import('../helpers/ai')
    const calls = installRecordingAI(JSON.stringify({ score: 12, feedback: 'ok' }))

    const assignmentId = await publishAssignment()
    await submitAs(await asStudent1(), assignmentId)

    // The rubric is injected into the user message, inside the teacher_context JSON field.
    const gradingCall = calls.find((c) => c.userMessage.includes('teacher_context'))
    expect(gradingCall).toBeDefined()
    expect(gradingCall!.userMessage).toContain(RUBRIC)
    // And the generic default it used to substitute is gone.
    expect(gradingCall!.userMessage).not.toContain('Sé justo y proporciona retroalimentación constructiva')
  })

  test('falls back to a generic rubric only when the teacher set none', async () => {
    const { installRecordingAI } = await import('../helpers/ai')
    const calls = installRecordingAI(JSON.stringify({ score: 12, feedback: 'ok' }))

    const token = await asTeacher1()
    const created = await app.request(
      '/api/teacher/assignments',
      authed(token, {
        method: 'POST',
        body: {
          classId: IDS.class1,
          assignmentType: 'comprehension',
          instructions: 'Escribe un análisis del texto.',
          maxScore: 20,
        },
      }),
    )
    const assignmentId = (await body(created)).id

    await app.request(
      `/api/student/assignments/${assignmentId}/submit`,
      authed(await asStudent1(), { method: 'POST', body: { content: 'Mi análisis del texto.' } }),
    )

    const gradingCall = calls.find((c) => c.userMessage.includes('teacher_context'))
    expect(gradingCall!.userMessage).toContain('Sé justo')
  })

  test('a grading failure is recorded and never released as a zero', async () => {
    const assignmentId = await publishAssignment()
    installFailingAI('provider down')

    const submit = await submitAs(await asStudent1(), assignmentId)
    // The submission itself must still succeed — the student's work is saved.
    expect(submit.status).toBe(201)

    const row = submissionRow(assignmentId, IDS.student1)
    expect(row.released).toBe(0)
    expect(row.score).toBeNull()
    expect(row.status).toBe('pending')
    expect(row.grading_error).toBe('grade_evaluation_failed')

    // The student is not shown a fabricated zero.
    const detail = await app.request(
      `/api/student/assignments/${assignmentId}`,
      authed(await asStudent1()),
    )
    expect((await body(detail)).score).toBeNull()

    // The teacher can see it needs attention.
    const list = await app.request('/api/teacher/assignments', authed(await asTeacher1()))
    const listed = (await body(list)).find((a: any) => a.id === assignmentId)
    expect(listed.pending_count).toBe(1)
  })

  test('the teacher can re-run AI grading over an unreleased draft', async () => {
    const assignmentId = await publishAssignment()
    await submitAs(await asStudent1(), assignmentId)
    expect(submissionRow(assignmentId, IDS.student1).released).toBe(0)

    const regrade = await app.request(
      `/api/teacher/assignments/${assignmentId}/ai-grade`,
      authed(await asTeacher1(), { method: 'POST', body: { rubric: RUBRIC, maxScore: 20 } }),
    )
    expect(regrade.status).toBe(200)
    // Previously this matched only status='pending', so an AI-drafted row was
    // invisible here and the teacher was told "0 entregas evaluadas".
    expect((await body(regrade)).graded).toBe(1)
    const draft = db.query('SELECT id, graded_at FROM assignment_submissions WHERE assignment_id = ?').get(assignmentId) as any
    expect(draft.graded_at).toBeGreaterThan(0)
    db.run('UPDATE assignment_submissions SET graded_at = NULL WHERE id = ?', [draft.id])
    const release = await app.request(`/api/teacher/assignments/${assignmentId}/release-selected`, authed(await asTeacher1(), {
      method:'POST', body:{submissionIds:[draft.id]},
    }))
    expect(await body(release)).toMatchObject({published:1})
    expect((db.query('SELECT graded_at FROM assignment_submissions WHERE id = ?').get(draft.id) as any).graded_at).toBeGreaterThan(0)
  })

  test('the teacher can AI-grade only the selected submissions', async () => {
    const assignmentId = await publishAssignment()
    await submitAs(await asStudent1(), assignmentId)
    await submitAs(await asStudent2(), assignmentId)
    db.run('UPDATE assignment_submissions SET graded_at = NULL WHERE assignment_id = ?', [assignmentId])
    const chosen = db.query('SELECT id FROM assignment_submissions WHERE assignment_id = ? AND student_id = ?').get(assignmentId, IDS.student1) as any

    const response = await app.request(
      `/api/teacher/assignments/${assignmentId}/ai-grade`,
      authed(await asTeacher1(), { method: 'POST', body: { submissionIds: [chosen.id, 'not-in-this-assignment'] } }),
    )
    expect(response.status).toBe(200)
    const result = await body(response)
    expect(result.graded).toBe(1)
    expect(result.results.map((r: any) => r.submissionId)).toEqual([chosen.id])
    expect((db.query('SELECT graded_at FROM assignment_submissions WHERE id = ?').get(chosen.id) as any).graded_at).toBeGreaterThan(0)
    expect((db.query('SELECT graded_at FROM assignment_submissions WHERE assignment_id = ? AND student_id = ?').get(assignmentId, IDS.student2) as any).graded_at).toBeNull()
  })

  test('the student profile lists the assignment with only the released grade', async () => {
    const assignmentId = await publishAssignment()
    await submitAs(await asStudent1(), assignmentId)
    db.run('UPDATE assignment_submissions SET ai_score = 91, released = 0, score = NULL WHERE assignment_id = ?', [assignmentId])
    const profile = async () => body(await app.request(`/api/teacher/student/${IDS.student1}`, authed(await asTeacher1())))
    let item = (await profile()).assignments.find((a: any) => a.id === assignmentId)
    expect(item).toMatchObject({ status: 'submitted', score: null })
    db.run('UPDATE assignment_submissions SET released = 1, score = 80 WHERE assignment_id = ?', [assignmentId])
    const data = await profile()
    item = data.assignments.find((a: any) => a.id === assignmentId)
    expect(item).toMatchObject({ status: 'graded', score: 80 })
    expect(data.assignmentSummary.graded).toBeGreaterThanOrEqual(1)
  })

  test('the submissions list never exposes the raw grading audit', async () => {
    const assignmentId = await publishAssignment()
    await submitAs(await asStudent1(), assignmentId)
    db.run(`UPDATE assignment_submissions SET grading_audit = ? WHERE assignment_id = ?`, [JSON.stringify({ systemPrompt: 'internal prompt', response: { criteria: [{ id: 'c1', score: 3, explanation: 'Ok.' }] } }), assignmentId])
    const response = await app.request(`/api/teacher/assignments/${assignmentId}/submissions`, authed(await asTeacher1()))
    const [submission] = (await body(response)).submissions
    expect(submission).not.toHaveProperty('grading_audit')
    expect(JSON.stringify(submission)).not.toContain('internal prompt')
    expect(submission.criteria_scores).toEqual([{ id: 'c1', label: 'c1', maxPoints: null, score: 3, explanation: 'Ok.', evidence: [] }])
  })

  test('a teacher override wins over the AI draft', async () => {
    const assignmentId = await publishAssignment()
    await submitAs(await asStudent1(), assignmentId)

    const sub = db
      .query('SELECT id FROM assignment_submissions WHERE assignment_id = ?')
      .get(assignmentId) as any

    const patch = await app.request(
      `/api/teacher/assignments/submissions/${sub.id}`,
      authed(await asTeacher1(), { method: 'PATCH', body: { score: 20, feedback: 'Perfecto.' } }),
    )
    expect(patch.status).toBe(200)

    const detail = await app.request(
      `/api/student/assignments/${assignmentId}`,
      authed(await asStudent1()),
    )
    const detailBody = await body(detail)
    expect(detailBody.score).toBe(20)
    expect(detailBody.feedback).toBe('Perfecto.')
  })

  test('a student from another group cannot see or submit the assignment', async () => {
    const assignmentId = await publishAssignment()

    const work = await app.request('/api/student/work', authed(await asStudent3()))
    expect((await body(work)).assignments.map((a: any) => a.id)).not.toContain(assignmentId)

    const submit = await submitAs(await asStudent3(), assignmentId)
    expect(submit.status).toBe(404)
  })

  test('a second submission from the same student is rejected', async () => {
    const assignmentId = await publishAssignment()
    expect((await submitAs(await asStudent1(), assignmentId)).status).toBe(201)
    expect((await submitAs(await asStudent1(), assignmentId)).status).toBe(409)
  })
})

describe('grounded assignment lifecycle (EXTRA-01 / EXTRA-02)', () => {
  test('generate from a unit → sources survive publish → student receives it', async () => {
    const { seedCurriculum } = await import('../helpers/fixtures')
    seedCurriculum()

    const unitId = (db
      .query('SELECT id FROM toc_items WHERE unit_name = ?')
      .get('Triángulos y ángulos') as { id: string }).id

    // 1. Generate, anchored to a curriculum unit.
    const gen = await body(
      await app.request(
        '/api/teacher/assignments/generate',
        authed(await asTeacher1(), {
          method: 'POST',
          body: { classId: IDS.class1, tocItemId: unitId, prompt: '2 problemas' },
        }),
      ),
    )
    expect(gen.unitName).toBe('Triángulos y ángulos')
    expect(gen.fuentes.length).toBeGreaterThan(0)
    expect(gen.questions.every((q: any) => q.fuentes.length > 0)).toBe(true)

    // 2. Publish exactly what the generator returned.
    const created = await app.request(
      '/api/teacher/assignments',
      authed(await asTeacher1(), {
        method: 'POST',
        body: {
          classId: IDS.class1,
          assignmentType: gen.assignmentType,
          instructions: gen.instructions,
          questions: gen.questions,
          maxScore: gen.suggestedMaxScore,
          rubric: RUBRIC,
          fuentes: gen.fuentes,
          unitId: gen.unitId,
        },
      }),
    )
    expect(created.status).toBe(201)
    const assignmentId = (await body(created)).id

    // 3. Provenance survived the write — this is where `points` used to vanish.
    const row = db
      .query('SELECT questions, sources, unit_id FROM published_assignments WHERE id = ?')
      .get(assignmentId) as any
    const stored = JSON.parse(row.questions)
    expect(stored.every((q: any) => q.points > 0)).toBe(true)
    expect(stored.every((q: any) => Array.isArray(q.fuentes) && q.fuentes.length > 0)).toBe(true)
    expect(JSON.parse(row.sources).length).toBeGreaterThan(0)
    expect(row.unit_id).toBe(unitId)

    // 4. Every stored citation still resolves to a real chunk.
    for (const q of stored) {
      for (const f of q.fuentes) {
        const chunk = db.query('SELECT id FROM pdf_chunks WHERE id = ?').get(f.chunkId)
        expect(chunk).toBeTruthy()
      }
    }

    // 5. The student receives it as normal.
    const work = await body(await app.request('/api/student/work', authed(await asStudent1())))
    expect(work.assignments.map((a: any) => a.id)).toContain(assignmentId)
  })
})

describe('mixed question types — generate, answer, grade end to end', () => {
  test('teacher generates 2 MCQ + 1 open → student answers both kinds → combined score is correct', async () => {
    const { seedCurriculum } = await import('../helpers/fixtures')
    const { installFixedAI, ASSIGNMENT_JSON_MIXED_TYPES, installRecordingAI } = await import('../helpers/ai')
    seedCurriculum()

    const unitId = (db
      .query('SELECT id FROM toc_items WHERE unit_name = ?')
      .get('Triángulos y ángulos') as { id: string }).id

    // 1. Generate a mix the teacher explicitly asked for.
    installFixedAI(ASSIGNMENT_JSON_MIXED_TYPES)
    const gen = await body(
      await app.request(
        '/api/teacher/assignments/generate',
        authed(await asTeacher1(), {
          method: 'POST',
          body: {
            classId: IDS.class1,
            tocItemId: unitId,
            prompt: '2 preguntas de opción múltiple y 1 pregunta abierta',
          },
        }),
      ),
    )
    expect(gen.questions.filter((q: any) => q.type === 'mcq')).toHaveLength(2)
    expect(gen.questions.filter((q: any) => q.type === 'open')).toHaveLength(1)

    // 2. Publish as-is.
    const created = await app.request(
      '/api/teacher/assignments',
      authed(await asTeacher1(), {
        method: 'POST',
        body: {
          classId: IDS.class1,
          assignmentType: gen.assignmentType,
          instructions: gen.instructions,
          questions: gen.questions,
          maxScore: gen.suggestedMaxScore,
          rubric: RUBRIC,
          unitId: gen.unitId,
        },
      }),
    )
    const assignmentId = (await body(created)).id

    // 3. The student sees real options before answering, not a blank text box.
    const detail = await body(
      await app.request(`/api/student/assignments/${assignmentId}`, authed(await asStudent1())),
    )
    const [q1, q2, q3] = detail.questions
    expect(q1.type).toBe('mcq')
    expect(q1.options).toHaveLength(4)
    expect(q2.type).toBe('mcq')
    expect(q3.type).toBe('open')

    // 4. Answer: correct mcq, wrong mcq, and an open answer the AI will grade.
    installRecordingAI(JSON.stringify({ score: 7, feedback: 'Buena explicación de la desigualdad del triángulo.' }))
    const wrongOption = q2.options.find((o: string) => o !== gen.questions[1].answer)
    const submit = await app.request(
      `/api/student/assignments/${assignmentId}/submit`,
      authed(await asStudent1(), {
        method: 'POST',
        body: {
          answers: [
            gen.questions[0].answer,        // q1: correct (10 pts)
            wrongOption,                    // q2: wrong (0 of 10 pts)
            'La suma de dos lados debe superar al tercero.', // q3: AI-graded (out of 10, scored 7)
          ],
        },
      }),
    )
    expect(submit.status).toBe(201)

    // 5. Deterministic score computed immediately, correctly split.
    const row = db
      .query('SELECT ai_score, released FROM assignment_submissions WHERE assignment_id = ? AND student_id = ?')
      .get(assignmentId, IDS.student1) as any
    expect(row.ai_score).toBe(17) // 10 (correct mcq) + 0 (wrong mcq) + 7 (AI on the open question)
    expect(row.released).toBe(0)

    // 6. Teacher publishes the draft.
    await app.request(
      `/api/teacher/assignments/${assignmentId}/publish-all`,
      authed(await asTeacher1(), { method: 'POST', body: {} }),
    )

    // 7. Student sees the final score AND per-mcq correctness, now that it's released.
    const after = await body(
      await app.request(`/api/student/assignments/${assignmentId}`, authed(await asStudent1())),
    )
    expect(after.score).toBe(17)
    expect(after.questions[0].answer).toBeTruthy() // answer key visible post-submission
  })
})

describe('assignment CSV export — grading details are complete', () => {
  test('an unreleased AI draft still shows its score, not a blank cell', async () => {
    // Most submissions sit exactly here: auto-drafted, not yet published. The
    // CSV used to read only score/feedback (null pre-release) and export a
    // blank grade for every one of them.
    const assignmentId = await publishAssignment()
    await submitAs(await asStudent1(), assignmentId)

    const row = submissionRow(assignmentId, IDS.student1)
    expect(row.released).toBe(0)
    expect(row.ai_score).toBe(17)

    const res = await app.request(
      `/api/teacher/assignments/${assignmentId}/csv`,
      authed(await asTeacher1()),
    )
    expect(res.status).toBe(200)
    const { csv } = await body(res)
    // score=17, max=20, pct=85% — the row this submission produces.
    expect(csv).toContain(',17,20,85%,')
    expect(csv).toContain('Borrador IA')
  })

  test('the CSV includes what the student actually answered', async () => {
    const assignmentId = await publishAssignment()
    await submitAs(await asStudent1(), assignmentId)

    const res = await app.request(
      `/api/teacher/assignments/${assignmentId}/csv`,
      authed(await asTeacher1()),
    )
    const { csv } = await body(res)
    expect(csv).toContain('El ángulo mide 50°')
    expect(csv).toContain('No puede existir')
  })

  test('a per-question breakdown, once computed, is persisted and exported as its own column', async () => {
    installFixedAI(JSON.stringify({
      score: 15,
      feedback: 'Buen trabajo en general.',
      question_breakdown: [
        { question: 'Ángulo faltante', score: 10, max_points: 10, feedback: 'Correcto.' },
        { question: 'Desigualdad del triángulo', score: 5, max_points: 10, feedback: 'Incompleto.' },
      ],
    }))
    const assignmentId = await publishAssignment()
    await submitAs(await asStudent1(), assignmentId)

    const row = db
      .query('SELECT question_breakdown FROM assignment_submissions WHERE assignment_id = ? AND student_id = ?')
      .get(assignmentId, IDS.student1) as any
    expect(row.question_breakdown).toBeTruthy()
    expect(JSON.parse(row.question_breakdown)).toHaveLength(2)

    const res = await app.request(
      `/api/teacher/assignments/${assignmentId}/csv`,
      authed(await asTeacher1()),
    )
    const { csv } = await body(res)
    expect(csv).toContain('Desglose por pregunta')
    expect(csv).toContain('10/10')
    expect(csv).toContain('5/10')
  })

  test('a manually-graded-but-unpublished submission also shows its score, not just AI drafts', async () => {
    const assignmentId = await publishAssignment()
    await submitAs(await asStudent1(), assignmentId)

    const subRow = db
      .query('SELECT id FROM assignment_submissions WHERE assignment_id = ? AND student_id = ?')
      .get(assignmentId, IDS.student1) as any

    await app.request(
      `/api/teacher/assignments/submissions/${subRow.id}`,
      authed(await asTeacher1(), {
        method: 'PATCH',
        body: { score: 19, feedback: 'Excelente procedimiento.', release: false },
      }),
    )

    const res = await app.request(
      `/api/teacher/assignments/${assignmentId}/csv`,
      authed(await asTeacher1()),
    )
    const { csv } = await body(res)
    expect(csv).toContain(',19,20,95%,')
    expect(csv).toContain('Calificado manualmente (sin publicar)')
    expect(csv).toContain('Excelente procedimiento')
  })
})

describe('assignment titles', () => {
  test('keeps the teacher\'s own title through renumbering and numbers untitled ones', async () => {
    const custom = await publishAssignment()
    const untitled = await publishAssignment({ title: '' })
    await publishAssignment({ title: 'Repaso de ángulos' })

    const row = (id: string) =>
      db.query('SELECT title, instructions, assignment_number FROM published_assignments WHERE id = ?').get(id) as {
        title: string
        instructions: string
        assignment_number: number
      }
    expect(row(custom)).toEqual({ title: 'Tarea de triángulos', instructions: 'Resuelve los problemas mostrando tu procedimiento.', assignment_number: 1 })
    expect(row(untitled).title).toBe('Preguntas y respuestas 2')

    // Deleting the first renumbers the rest; generated titles follow, custom ones stay.
    const token = await asTeacher1()
    const del = await app.request(`/api/teacher/assignments/${custom}`, authed(token, { method: 'DELETE' }))
    expect(del.status).toBe(200)
    expect(row(untitled)).toMatchObject({ title: 'Preguntas y respuestas 1', assignment_number: 1 })
  })
})

for (const fail of [false,true]) {
  test(`release during teacher Q&A grading fences the ${fail ? 'error' : 'result'}`, async () => {
    const id = await publishAssignment()
    await submitAs(await asStudent1(), id)
    const token = await asTeacher1()
    const {setAIHandler} = await import('../../src/services/openai')
    const sub = db.query('SELECT id FROM assignment_submissions WHERE assignment_id = ?').get(id) as any
    setAIHandler(async () => {
      const response = await app.request(`/api/teacher/assignments/${id}/release-selected`,authed(token,{method:'POST',body:{submissionIds:[sub.id]}}))
      expect(await body(response)).toMatchObject({published:1})
      if (fail) throw new Error('late provider error')
      return {text:JSON.stringify({score:0,feedback:'late grade'}),tokensUsed:1,fromCache:false}
    })
    const response = await app.request(`/api/teacher/assignments/${id}/ai-grade`,authed(token,{method:'POST',body:{}}))
    expect(await body(response)).toMatchObject({graded:0,failed:0})
    expect(submissionRow(id,IDS.student1)).toMatchObject({released:1,grading_error:null})
  })
}
