/**
 * EXTRA-01 / EXTRA-02 — assignment generation is grounded in the book.
 *
 * `/assignments/generate` used to be a bare `callAI` on the teacher's prompt:
 * no retrieval, no subject filter, no citations. That is why asking for homework
 * returned generic content unrelated to the class. These tests pin the contract
 * that replaced it.
 */
import { describe, expect, test, beforeEach } from 'bun:test'
import { app } from '../../src/index'
import { db } from '../../src/db/client'
import {
  installDefaultAI,
  installFixedAI,
  installRecordingAI,
  installSequencedAI,
  ASSIGNMENT_JSON_BAD_SOURCE,
  ASSIGNMENT_JSON_MIXED_TYPES,
  ASSIGNMENT_JSON_COMPREHENSION,
  ASSIGNMENT_JSON_MCQ_PRIORITY,
} from '../helpers/ai'
import { DISCIPLINE_MATH, IDS, SUBJECT_1, resetAll, seedCurriculum } from '../helpers/fixtures'
import { asTeacher1, asTeacher2, authed } from '../helpers/auth'

async function body<T = any>(res: Response): Promise<T> {
  return (await res.json()) as T
}

function unitIdFor(name: string): string {
  return (db.query('SELECT id FROM toc_items WHERE unit_name = ?').get(name) as { id: string }).id
}

async function generate(extra: Record<string, unknown> = {}) {
  return app.request(
    '/api/teacher/assignments/generate',
    authed(await asTeacher1(), {
      method: 'POST',
      body: { classId: IDS.class1, prompt: '2 problemas', ...extra },
    }),
  )
}

beforeEach(() => {
  resetAll()
  installDefaultAI()
  seedCurriculum()
})

describe('assignment generation is book-grounded', () => {
  test('a class is required — without one there is no book to ground in', async () => {
    const res = await app.request(
      '/api/teacher/assignments/generate',
      authed(await asTeacher1(), { method: 'POST', body: { prompt: '4 preguntas' } }),
    )
    expect(res.status).toBe(400)
    expect((await body(res)).classRequired).toBe(true)
  })

  test('another teacher cannot generate against a class that is not theirs', async () => {
    const res = await app.request(
      '/api/teacher/assignments/generate',
      authed(await asTeacher2(), {
        method: 'POST',
        body: { classId: IDS.class1, prompt: '2 problemas' },
      }),
    )
    expect(res.status).toBe(404)
  })

  test('returns sources drawn from the book, not from the model', async () => {
    const res = await generate({ tocItemId: unitIdFor('Triángulos y ángulos') })
    expect(res.status).toBe(200)
    const b = await body(res)

    expect(b.fuentes.length).toBeGreaterThan(0)
    for (const f of b.fuentes) {
      expect(f.chunkId).toBeTruthy()
      expect(f.libro).toBeTruthy()
      // Verifiable: the citation resolves to a real chunk row.
      const row = db.query('SELECT book_title, page_approx FROM pdf_chunks WHERE id = ?').get(f.chunkId) as any
      expect(row).toBeTruthy()
      expect(f.libro).toBe(row.book_title)
      expect(f.pagina).toBe(row.page_approx)
    }
  })

  test('every question carries a resolvable source', async () => {
    const b = await body(await generate({ tocItemId: unitIdFor('Triángulos y ángulos') }))
    const known = new Set(b.fuentes.map((f: any) => f.chunkId))
    expect(b.questions.length).toBeGreaterThan(0)
    for (const q of b.questions) {
      expect(q.fuentes.length).toBeGreaterThan(0)
      for (const f of q.fuentes) expect(known.has(f.chunkId)).toBe(true)
    }
  })

  test('questions citing a source that was never offered are dropped', async () => {
    installFixedAI(ASSIGNMENT_JSON_BAD_SOURCE)
    const b = await body(await generate({ tocItemId: unitIdFor('Triángulos y ángulos') }))

    const texts = b.questions.map((q: any) => q.text)
    expect(texts).toContain('Calcula el ángulo faltante si los otros miden 47° y 83°.')
    // F99 was never offered, and the third question cited nothing at all.
    expect(texts).not.toContain('Pregunta inventada sin respaldo del libro.')
    expect(texts).not.toContain('Otra pregunta sin fuente alguna.')
  })

  test('the unit reaches the retrieval query, not just the prompt', async () => {
    const { installRecordingAI } = await import('../helpers/ai')
    const calls = installRecordingAI(
      JSON.stringify({
        assignmentType: 'qa', title: 't', instructions: 'i', suggestedMaxScore: 10,
        questions: [{ text: 'Calcula algo.', points: 10, fuentes: ['F1'] }],
      }),
    )
    await generate({ tocItemId: unitIdFor('Triángulos y ángulos') })

    const call = calls.find((c) => c.systemPrompt.includes('CONTEXTO DEL LIBRO'))
    expect(call).toBeDefined()
    expect(call!.systemPrompt).toContain('UNIDAD: Triángulos y ángulos')
    // The retrieved passage really is the triangles chunk.
    expect(call!.systemPrompt).toContain('180 grados')
  })

  /**
   * Regression for a real production 500: `isExactScience` was called at the
   * no-unit fallback (`unit?.is_exact_science === 1 || isExactScience(...)`)
   * but never imported into this route file. Every test that passed a
   * `tocItemId` masked it — the seeded fixture unit has `is_exact_science: 1`,
   * so `||` short-circuited before the broken import was ever reached. It only
   * threw on the free-text-only path with no unit selected, which is exactly
   * what happens when a teacher's curriculum picker has no content to offer
   * (found by hitting a real account's real, unpicked class).
   */
  test('generating with no tocItemId (free-text only) does not 500', async () => {
    const res = await generate({ prompt: 'triángulos y ángulos, 4 preguntas de opción múltiple' })
    expect(res.status).toBe(200)
    const b = await body(res)
    expect(b.questions.length).toBeGreaterThan(0)
  })

  test('a unit with no book content fails closed instead of inventing', async () => {
    const emptyUnit = (db.query(
      `INSERT INTO toc_items (id, grade, book_title, file_name, subject, unit_name, page_number, item_order, depth, discipline)
       VALUES ('toc-empty', 7, 'Libro', 'f.json', ?, 'Unidad sin contenido', 900, 99, 1, ?) RETURNING id`,
    ).get(SUBJECT_1, DISCIPLINE_MATH) as { id: string }).id

    const res = await generate({ tocItemId: emptyUnit, prompt: 'zzzqqq sin coincidencias' })
    expect(res.status).toBe(422)
    const b = await body(res)
    expect(b.unitEmpty).toBe(true)
    expect(b.questions).toBeUndefined()
  })

  test('a unit belonging to another class is rejected', async () => {
    const other = (db.query(
      `INSERT INTO toc_items (id, grade, book_title, file_name, subject, unit_name, page_number, item_order, depth)
       VALUES ('toc-other', 8, 'Libro', 'f.json', 'Lenguajes', 'Otra unidad', 10, 0, 1) RETURNING id`,
    ).get() as { id: string }).id

    const res = await generate({ tocItemId: other })
    expect(res.status).toBe(400)
  })

  test('a subject with no ingested book is refused up front', async () => {
    db.run('DELETE FROM pdf_chunks')
    const res = await generate({ tocItemId: unitIdFor('Triángulos y ángulos') })
    expect(res.status).toBe(400)
    expect((await body(res)).noBookContent).toBe(true)
  })

  test('points survive generation — they drive the grading prompt', async () => {
    const b = await body(await generate({ tocItemId: unitIdFor('Triángulos y ángulos') }))
    for (const q of b.questions) expect(q.points).toBeGreaterThan(0)
  })
})

describe('question types — the bug report: "4 MCQ" produced open-ended prompts', () => {
  test('a mixed "2 MCQ + 1 open" request returns both kinds, all grounded', async () => {
    installFixedAI(ASSIGNMENT_JSON_MIXED_TYPES)
    const b = await body(
      await generate({
        tocItemId: unitIdFor('Triángulos y ángulos'),
        prompt: '2 preguntas de opción múltiple y 1 pregunta abierta',
      }),
    )

    expect(b.questions).toHaveLength(3)
    const mcq = b.questions.filter((q: any) => q.type === 'mcq')
    const open = b.questions.filter((q: any) => q.type === 'open')
    expect(mcq).toHaveLength(2)
    expect(open).toHaveLength(1)

    for (const q of mcq) {
      expect(q.options).toHaveLength(4)
      expect(q.options).toContain(q.answer)
      // No fake filler — every option is real generated text.
      for (const o of q.options) expect(o).not.toMatch(/^Opción [A-D]$/)
      // Still grounded: the fix must not trade citations away for types.
      expect(q.fuentes.length).toBeGreaterThan(0)
    }
    expect(open[0].fuentes.length).toBeGreaterThan(0);
  })

  test('an mcq with the wrong option count is dropped, not shown broken', async () => {
    installFixedAI(
      JSON.stringify({
        assignmentType: 'qa',
        title: 't',
        instructions: 'i',
        suggestedMaxScore: 10,
        questions: [
          // Only 3 options — malformed.
          { type: 'mcq', text: 'Pregunta rota.', options: ['A', 'B', 'C'], answer: 'A', points: 10, fuentes: ['F1'] },
          { type: 'open', text: 'Pregunta válida.', points: 10, fuentes: ['F1'] },
        ],
      }),
    )
    const b = await body(await generate({ tocItemId: unitIdFor('Triángulos y ángulos') }))
    expect(b.questions.map((q: any) => q.text)).not.toContain('Pregunta rota.')
    expect(b.questions.map((q: any) => q.text)).toContain('Pregunta válida.')
  })

  test('a request with no type keywords still defaults to open — back-compat', async () => {
    const b = await body(await generate({ tocItemId: unitIdFor('Triángulos y ángulos') }))
    for (const q of b.questions) expect(q.type).toBe('open')
  })

  test('explicit question type choices are sent to the model as a balanced mix', async () => {
    const calls = installRecordingAI(ASSIGNMENT_JSON_MIXED_TYPES)
    await generate({
      tocItemId: unitIdFor('Triángulos y ángulos'),
      questionCount: 5,
      questionTypes: ['open', 'short', 'mcq'],
    })
    const call = calls.find((c) => c.systemPrompt.includes('CONTEXTO DEL LIBRO'))
    expect(call).toBeDefined()
    expect(call!.systemPrompt).toContain('Usa exclusivamente estos tipos: open, short, mcq')
    expect(call!.systemPrompt).toContain('2 open, 2 short, 1 mcq')
    expect(call!.systemPrompt).toContain('"short" es una respuesta breve')
  })
})

describe('students never see the answer key before submitting', () => {
  test('GET /assignments/:id withholds "answer" until the student has submitted', async () => {
    const { asStudent1, authed: authedStudent } = await import('../helpers/auth')
    installFixedAI(ASSIGNMENT_JSON_MIXED_TYPES)

    const gen = await body(
      await generate({
        tocItemId: unitIdFor('Triángulos y ángulos'),
        prompt: '2 preguntas de opción múltiple y 1 pregunta abierta',
      }),
    )
    const published = await body(
      await app.request(
        '/api/teacher/assignments',
        authed(await asTeacher1(), {
          method: 'POST',
          body: {
            classId: IDS.class1,
            assignmentType: gen.assignmentType,
            instructions: gen.instructions,
            questions: gen.questions,
            maxScore: gen.suggestedMaxScore,
            unitId: gen.unitId,
          },
        }),
      ),
    )

    // Before submitting: options are visible (the student needs to see the
    // choices), the correct answer is not.
    const before = await body(
      await app.request(`/api/student/assignments/${published.id}`, authedStudent(await asStudent1())),
    )
    const mcqBefore = before.questions.find((q: any) => q.type === 'mcq')
    expect(mcqBefore.options).toHaveLength(4)
    expect(mcqBefore.answer).toBeUndefined()

    await app.request(
      `/api/student/assignments/${published.id}/submit`,
      authedStudent(await asStudent1(), {
        method: 'POST',
        body: { answers: before.questions.map((q: any) => q.options?.[0] ?? 'respuesta') },
      }),
    )

    // After submitting: the answer key is visible for review.
    const after = await body(
      await app.request(`/api/student/assignments/${published.id}`, authedStudent(await asStudent1())),
    )
    const mcqAfter = after.questions.find((q: any) => q.type === 'mcq')
    expect(mcqAfter.answer).toBeTruthy()
  })
})

describe('assignmentType selection — "Comprensión lectora" must not become MCQ', () => {
  test('a comprehension response is passed through, not coerced to qa', async () => {
    installFixedAI(ASSIGNMENT_JSON_COMPREHENSION)
    const res = await generate({ tocItemId: unitIdFor('Triángulos y ángulos'), prompt: 'Comprensión lectora' })
    expect(res.status).toBe(200)
    const b = await body(res)
    expect(b.assignmentType).toBe('comprehension')
    expect(b.questions).toEqual([])
    // A comprehension result still doesn't need sources on individual
    // questions (there are none), but the assignment itself came from the book.
    expect(b.instructions.length).toBeGreaterThan(0)
  })

  test('the prompt sent to the model explains when to choose comprehension vs qa', async () => {
    const calls = installRecordingAI(ASSIGNMENT_JSON_COMPREHENSION)
    await generate({ tocItemId: unitIdFor('Triángulos y ángulos'), prompt: 'Comprensión lectora' })

    const call = calls.find((c) => c.systemPrompt.includes('CONTEXTO DEL LIBRO'))
    expect(call).toBeDefined()
    expect(call!.systemPrompt).toContain('TIPO DE TAREA')
    expect(call!.systemPrompt).toContain('"comprehension"')
    // The explicit anti-default instruction — this is the actual fix.
    expect(call!.systemPrompt).toContain('no conviertas')
    expect(call!.systemPrompt).toContain('NUNCA "mcq" por defecto')
  })

  test('a qa response with only open questions still validates and returns them', async () => {
    installFixedAI(
      JSON.stringify({
        assignmentType: 'qa',
        title: 'Análisis',
        instructions: 'Responde con tus propias palabras.',
        suggestedMaxScore: 20,
        questions: [
          { type: 'open', text: '¿Por qué la desigualdad del triángulo importa?', points: 10, fuentes: ['F1'] },
          { type: 'open', text: 'Explica cómo se construye un triángulo con regla y compás.', points: 10, fuentes: ['F1'] },
        ],
      }),
    )
    const res = await generate({ tocItemId: unitIdFor('Triángulos y ángulos'), prompt: '3 preguntas de análisis' })
    const b = await body(res)
    expect(b.assignmentType).toBe('qa')
    expect(b.questions.every((q: any) => q.type === 'open')).toBe(true)
  })

  test('an explicit question count/type wins over "comprensión lectora" mentioned in the same prompt', async () => {
    // Bug: "4 preguntas MCQ, comprensión lectora" used to silently drop the MCQ
    // request and come back as assignmentType "comprehension" with zero questions.
    installFixedAI(ASSIGNMENT_JSON_MCQ_PRIORITY)
    const res = await generate({
      tocItemId: unitIdFor('Triángulos y ángulos'),
      prompt: '4 preguntas MCQ, comprensión lectora',
    })
    expect(res.status).toBe(200)
    const b = await body(res)
    expect(b.assignmentType).toBe('qa')
    expect(b.questions).toHaveLength(4)
    expect(b.questions.every((q: any) => q.type === 'mcq')).toBe(true)
  })

  test('the prompt tells the model an explicit count/type always beats "comprensión lectora"', async () => {
    const calls = installRecordingAI(ASSIGNMENT_JSON_MCQ_PRIORITY)
    await generate({
      tocItemId: unitIdFor('Triángulos y ángulos'),
      prompt: '4 preguntas MCQ, comprensión lectora',
    })
    const call = calls.find((c) => c.systemPrompt.includes('CONTEXTO DEL LIBRO'))
    expect(call).toBeDefined()
    expect(call!.systemPrompt).toContain('REGLA DE PRIORIDAD')
    expect(call!.systemPrompt).toContain('NUNCA descartes en silencio')
  })
})

describe('a "questions": [] response on a large ask is retried, not accepted immediately', () => {
  test('an empty qa response is retried once, and a non-empty retry is used', async () => {
    const empty = JSON.stringify({
      assignmentType: 'qa', title: 'x', instructions: 'x', suggestedMaxScore: 20, questions: [],
    })
    const calls = installSequencedAI([empty, ASSIGNMENT_JSON_MIXED_TYPES])
    const res = await generate({
      tocItemId: unitIdFor('Triángulos y ángulos'),
      prompt: '20 preguntas de opción múltiple',
    })
    expect(res.status).toBe(200)
    const b = await body(res)
    expect(b.questions.length).toBeGreaterThan(0)
    // Two AI calls happened: the empty first pass, then the retry that recovered it.
    expect(calls).toHaveLength(2)
    expect(calls[1].systemPrompt).toContain('NO es aceptable')
  })

  test('an empty retry too still 422s, with a hint to ask for fewer questions', async () => {
    const empty = JSON.stringify({
      assignmentType: 'qa', title: 'x', instructions: 'x', suggestedMaxScore: 20, questions: [],
    })
    installFixedAI(empty)
    const res = await generate({
      tocItemId: unitIdFor('Triángulos y ángulos'),
      prompt: '20 preguntas de opción múltiple',
    })
    expect(res.status).toBe(422)
    const b = await body(res)
    expect(b.error).toContain('número menor')
  })

  test('a small ask that legitimately comes back empty does not suggest reducing further', async () => {
    const empty = JSON.stringify({
      assignmentType: 'qa', title: 'x', instructions: 'x', suggestedMaxScore: 20, questions: [],
    })
    installFixedAI(empty)
    const res = await generate({ tocItemId: unitIdFor('Triángulos y ángulos'), prompt: '2 preguntas' })
    expect(res.status).toBe(422)
    const b = await body(res)
    expect(b.error).not.toContain('número menor')
  })
})
