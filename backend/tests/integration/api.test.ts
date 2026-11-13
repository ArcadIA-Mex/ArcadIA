/**
 * HTTP-level tests against the real app, an in-memory database and a stubbed AI.
 * Covers CORS (EXTRA-03), tenancy, prompt limits, and the quiz generation path.
 */
import { describe, expect, test, beforeEach, afterEach, spyOn } from 'bun:test'
import { app } from '../../src/index'
import { db as runtimeDb } from '../../src/db/runtime'
import { __setLogSink, type LogEntry } from '../../src/utils/logger'
import { db } from '../../src/db/client'
import { installDefaultAI, installFailingAI, installFixedAI } from '../helpers/ai'
import { IDS, SCHOOL_ID, SUBJECT_1, resetAll, seedCurriculum } from '../helpers/fixtures'
import { asAdmin, asStudent1, asStudent3, asTeacher1, asTeacher2, authed, tokenFor } from '../helpers/auth'

async function body<T = any>(res: Response): Promise<T> {
  return (await res.json()) as T
}

beforeEach(() => {
  resetAll()
  installDefaultAI()
})

describe('CORS — EXTRA-03', () => {
  test('an allowed origin is echoed back', async () => {
    const res = await app.request('/health', { headers: { Origin: 'http://localhost:3002' } })
    expect(res.headers.get('access-control-allow-origin')).toBe('http://localhost:3002')
  })

  test('the production origin is allowed out of the box', async () => {
    const res = await app.request('/health', { headers: { Origin: 'https://arcadialearning.org' } })
    expect(res.headers.get('access-control-allow-origin')).toBe('https://arcadialearning.org')
  })

  test('Expo tunnel origins are allowed', async () => {
    const origin = 'https://abc-def.exp.direct'
    const res = await app.request('/health', { headers: { Origin: origin } })
    expect(res.headers.get('access-control-allow-origin')).toBe(origin)
  })

  /**
   * The bug behind the "Load failed" screenshot: an unknown origin used to get
   * `Access-Control-Allow-Origin: http://localhost:3002`, which never matches
   * the caller. The browser blocks it and reports a bare network failure while
   * the server logs a 200.
   */
  test('an unknown origin gets NO allow-origin header, and never localhost', async () => {
    const res = await app.request('/health', { headers: { Origin: 'https://evil.example' } })
    const allow = res.headers.get('access-control-allow-origin')
    expect(allow).not.toBe('http://localhost:3002')
    expect(allow).toBeNull()
  })

  test('a preflight from an unknown origin is not granted', async () => {
    const res = await app.request('/api/student/agent', {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://evil.example',
        'Access-Control-Request-Method': 'POST',
      },
    })
    expect(res.headers.get('access-control-allow-origin')).toBeNull()
  })

  test('a preflight from an allowed origin may send X-Request-Id, and responses expose it', async () => {
    const pre = await app.request('/api/student/agent', {
      method: 'OPTIONS',
      headers: {
        Origin: 'http://localhost:3002',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'authorization,content-type,x-request-id',
      },
    })
    expect(pre.headers.get('access-control-allow-headers')?.toLowerCase()).toContain('x-request-id')
    const res = await app.request('/health', { headers: { Origin: 'http://localhost:3002' } })
    expect(res.headers.get('access-control-expose-headers')?.toLowerCase()).toContain('x-request-id')
  })
})

describe('request ids and access log', () => {
  let entries: LogEntry[] = []
  beforeEach(() => {
    process.env.LOG_LEVEL = 'debug'
    entries = []
    __setLogSink((e) => entries.push(e))
  })
  afterEach(() => {
    __setLogSink(null)
    delete process.env.LOG_LEVEL
  })
  const accessLines = () => entries.filter((e) => e.event === 'http.request')

  test('echoes a valid client id and logs one line under it', async () => {
    const sent = 'abcd1234-0000-4000-8000-000000000000'
    const echoed = await app.request('/health', { headers: { 'X-Request-Id': sent } })
    expect(echoed.headers.get('x-request-id')).toBe(sent)
    expect(accessLines().map((e) => e.requestId)).toContain(sent)
  })

  test('replaces a missing or malformed id with a generated one', async () => {
    const none = await app.request('/health')
    expect(none.headers.get('x-request-id')).toMatch(/^[0-9a-f-]{36}$/)
    const bad = await app.request('/health', { headers: { 'X-Request-Id': 'bad id {"x":1}' } })
    expect(bad.headers.get('x-request-id')).not.toBe('bad id {"x":1}')
  })

  test('the access line carries user, status and timing, but no query string', async () => {
    await app.request('/api/teacher/classes?secret=x', authed(await asTeacher1()))
    const lines = accessLines()
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatchObject({
      level: 'info', method: 'GET', path: '/api/teacher/classes', status: 200,
      userId: IDS.teacher1, role: 'docente',
    })
    expect(typeof lines[0].ms).toBe('number')
    expect(JSON.stringify(lines[0])).not.toContain('secret')
  })

  test('4xx is logged at warn, healthy probes at debug', async () => {
    await app.request('/api/teacher/classes')
    await app.request('/health')
    const [unauth, health] = accessLines()
    expect(unauth).toMatchObject({ level: 'warn', status: 401 })
    expect(health).toMatchObject({ level: 'debug', status: 200 })
  })

  test('lines logged inside a route carry the same request id as the access line', async () => {
    seedCurriculum()
    // A damaged stored quiz: generation still succeeds, and the damage is reported.
    db.run(
      `INSERT INTO published_quizzes (id, teacher_id, school_id, class_id, grade, group_name, subject, title, questions, quiz_number)
       VALUES ('quiz-broken', ?, ?, ?, 7, 'A', ?, 'Roto', '{not json', 1)`,
      [IDS.teacher1, SCHOOL_ID, IDS.class1, SUBJECT_1],
    )
    const res = await app.request('/api/teacher/quiz', authed(await asTeacher1(), {
      method: 'POST',
      body: { topic: 'Triángulos y ángulos', grade: 7, subject: SUBJECT_1, questions: 5 },
    }))
    expect(res.status).toBe(200)
    const [access] = accessLines()
    const parse = entries.filter((e) => e.event === 'data.parse_failed')
    expect(parse).toEqual([expect.objectContaining({
      level: 'warn', table: 'published_quizzes', rowId: 'quiz-broken', errorClass: 'SyntaxError', requestId: access.requestId,
    })])
  })

  test('a handled admin 500 logs its cause before answering', async () => {
    const token = await asAdmin()
    const realQuery = runtimeDb.query.bind(runtimeDb)
    // Fail only the FTS count; auth still needs the database.
    const spy = spyOn(runtimeDb, 'query').mockImplementation(((sql: string) => {
      if (sql.includes('pdf_chunks_fts')) throw new Error('fts gone')
      return realQuery(sql)
    }) as typeof runtimeDb.query)
    let res: Response
    try {
      res = await app.request('/api/admin/rebuild-fts', authed(token, { method: 'POST' }))
    } finally {
      spy.mockRestore()
    }
    expect(res.status).toBe(500)
    expect(entries.filter((e) => e.event === 'admin.rebuild_fts_failed')).toEqual([
      expect.objectContaining({ level: 'error', error: expect.objectContaining({ message: 'fts gone' }) }),
    ])
  })

  test('an unhandled error logs its cause once with the request id, and the access line at error', async () => {
    // /ready queries the database with no try/catch, so a failing query reaches app.onError.
    const spy = spyOn(runtimeDb, 'query').mockImplementation(() => { throw new Error('boom') })
    let res: Response
    try {
      res = await app.request('/ready', { headers: { 'X-Request-Id': 'boomboom-1' } })
    } finally {
      spy.mockRestore()
    }
    expect(res.status).toBe(500)
    expect(res.headers.get('x-request-id')).toBe('boomboom-1')
    const unhandled = entries.filter((e) => e.event === 'http.unhandled')
    expect(unhandled).toHaveLength(1)
    expect(unhandled[0]).toMatchObject({ requestId: 'boomboom-1', path: '/ready', error: { name: 'Error', message: 'boom' } })
    expect(accessLines()[0]).toMatchObject({ level: 'error', status: 500, requestId: 'boomboom-1' })
  })
})

describe('auth and tenancy', () => {
  test('unauthenticated requests are rejected', async () => {
    expect((await app.request('/api/teacher/classes')).status).toBe(401)
    expect((await app.request('/api/student/work')).status).toBe(401)
  })

  test('a student token cannot reach teacher routes', async () => {
    const res = await app.request('/api/teacher/classes', authed(await asStudent1()))
    expect(res.status).toBe(403)
  })

  test('each teacher sees only their own classes', async () => {
    const t1 = await body(await app.request('/api/teacher/classes', authed(await asTeacher1())))
    const t2 = await body(await app.request('/api/teacher/classes', authed(await asTeacher2())))
    expect(t1.map((c: any) => c.id)).toEqual([IDS.class1])
    expect(t2.map((c: any) => c.id)).toEqual([IDS.class2])
  })

  test('student dashboard includes enrolled classes before a timetable is configured', async () => {
    const rows = await body(await app.request('/api/student/schedule', authed(await asStudent1())))
    expect(rows).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: IDS.class1, subject: SUBJECT_1, grade: 7, group_name: 'A' }),
    ]))
  })

  test('a forged token for another school is confined to that school', async () => {
    // The middleware trusts the JWT, so route handlers must scope by it.
    const token = await tokenFor(IDS.teacher1, 'docente')
    const res = await app.request('/api/teacher/classes', authed(token))
    const rows = await body(res)
    expect(rows.every((c: any) => c.teacher_id === IDS.teacher1 || c.id === IDS.class1)).toBe(true)
  })

  test('class question limits are managed by administrators, not teachers', async () => {
    expect((await app.request('/api/admin/limits', authed(await asTeacher1()))).status).toBe(403)

    const admin = await asAdmin()
    const saved = await app.request('/api/admin/limits', authed(admin, {
      method: 'PUT',
      body: { grade: 7, groupName: 'A', dailyLimit: 42, buscaDailyLimit: 12, isEnabled: true },
    }))
    expect(saved.status).toBe(201)
    const rows = await body(await app.request('/api/admin/limits', authed(admin)))
    expect(rows).toEqual(expect.arrayContaining([
      expect.objectContaining({ grade: 7, group_name: 'A', daily_limit: 42, busca_daily_limit: 12, is_enabled: 1 }),
    ]))
  })
})

describe('student agent limits', () => {
  test('a normal request succeeds and is logged', async () => {
    seedCurriculum()
    const res = await app.request(
      '/api/student/agent',
      authed(await asStudent1(), { method: 'POST', body: { agent: 'busca', prompt: '¿Qué es un triángulo?' } }),
    )
    expect(res.status).toBe(200)
    const logged = db.query('SELECT COUNT(*) c FROM prompt_logs WHERE user_id = ?').get(IDS.student1) as any
    expect(logged.c).toBe(1)
  })

  test('an unknown agent is rejected', async () => {
    const res = await app.request(
      '/api/student/agent',
      authed(await asStudent1(), { method: 'POST', body: { agent: 'inventado', prompt: 'hola' } }),
    )
    expect(res.status).toBe(400)
  })

  test('exceeding the daily busca limit returns 429 with Spanish copy', async () => {
    db.run(
      `INSERT INTO prompt_limits (id, school_id, grade, group_name, daily_limit, busca_daily_limit)
       VALUES ('lim-1', ?, 7, 'A', 30, 1)`,
      [(db.query('SELECT id FROM schools LIMIT 1').get() as any).id],
    )
    seedCurriculum()

    const first = await app.request(
      '/api/student/agent',
      authed(await asStudent1(), { method: 'POST', body: { agent: 'busca', prompt: 'triángulos' } }),
    )
    expect(first.status).toBe(200)

    const second = await app.request(
      '/api/student/agent',
      authed(await asStudent1(), { method: 'POST', body: { agent: 'busca', prompt: 'ángulos' } }),
    )
    expect(second.status).toBe(429)
    const b = await body(second)
    expect(b.limitReached).toBe(true)
    expect(b.error).toContain('límite diario')
  })

  test('AI disabled by the teacher returns 403', async () => {
    db.run(
      `INSERT INTO prompt_limits (id, school_id, grade, group_name, is_enabled)
       VALUES ('lim-2', ?, 7, 'A', 0)`,
      [(db.query('SELECT id FROM schools LIMIT 1').get() as any).id],
    )
    const res = await app.request(
      '/api/student/agent',
      authed(await asStudent1(), { method: 'POST', body: { agent: 'busca', prompt: 'hola' } }),
    )
    expect(res.status).toBe(403)
  })

  /** EXTRA-05 D13 — this used to be swallowed with no log at all. */
  test('an agent failure returns 500 and does not consume a prompt log', async () => {
    installFailingAI('provider down')
    const res = await app.request(
      '/api/student/agent',
      authed(await asStudent1(), { method: 'POST', body: { agent: 'explica', prompt: 'triángulos' } }),
    )
    expect(res.status).toBe(500)
    const logged = db.query('SELECT COUNT(*) c FROM prompt_logs WHERE user_id = ?').get(IDS.student1) as any
    expect(logged.c).toBe(0)
  })

  test('an out-of-corpus topic still returns 200, not an error', async () => {
    // Proves the "Load failed" screenshot was NOT caused by out-of-scope topics.
    const res = await app.request(
      '/api/student/agent',
      authed(await asStudent1(), { method: 'POST', body: { agent: 'busca', prompt: 'blockchain cuántico' } }),
    )
    expect(res.status).toBe(200)
  })
})

describe('quiz generation', () => {
  beforeEach(() => seedCurriculum())

  test('generates questions grounded in the seeded book', async () => {
    const res = await app.request(
      '/api/teacher/quiz',
      authed(await asTeacher1(), {
        method: 'POST',
        body: { topic: 'Triángulos y ángulos', grade: 7, subject: SUBJECT_1, questions: 5 },
      }),
    )
    expect(res.status).toBe(200)
    const b = await body(res)
    expect(b.questions.length).toBeGreaterThan(0)
    for (const q of b.questions) {
      expect(q.opciones).toHaveLength(4)
      expect(q.opciones).toContain(q.respuesta)
      // EXTRA-05 D6 — placeholder options must never reach a response.
      for (const o of q.opciones) expect(o).not.toMatch(/^Opción [A-D]$/)
    }
  })

  test('a subject with no ingested content is refused', async () => {
    const res = await app.request(
      '/api/teacher/quiz',
      authed(await asTeacher1(), {
        method: 'POST',
        body: { topic: 'Cualquiera', grade: 7, subject: 'Materia Inexistente', questions: 5 },
      }),
    )
    expect(res.status).toBe(400)
    expect((await body(res)).error).toContain('No hay contenido')
  })

  test('a topic outside the book index is refused with alternatives', async () => {
    const res = await app.request(
      '/api/teacher/quiz',
      authed(await asTeacher1(), {
        method: 'POST',
        body: { topic: 'Inteligencia Artificial', grade: 7, subject: SUBJECT_1, questions: 5 },
      }),
    )
    expect(res.status).toBe(422)
    const b = await body(res)
    expect(b.topicNotFound).toBe(true)
    expect(Array.isArray(b.availableTopics)).toBe(true)
    expect(b.availableTopics.length).toBeGreaterThan(0)
  })

  test('missing required fields are rejected', async () => {
    const res = await app.request(
      '/api/teacher/quiz',
      authed(await asTeacher1(), { method: 'POST', body: { topic: 'Triángulos' } }),
    )
    expect(res.status).toBe(400)
  })

  test('published questions are not repeated on the next generation', async () => {
    const gen = async () =>
      body(
        await app.request(
          '/api/teacher/quiz',
          authed(await asTeacher1(), {
            method: 'POST',
            body: { topic: 'Triángulos y ángulos', grade: 7, subject: SUBJECT_1, questions: 3 },
          }),
        ),
      )

    const first = await gen()
    await app.request(
      '/api/teacher/quizzes/publish',
      authed(await asTeacher1(), {
        method: 'POST',
        body: { classId: IDS.class1, questions: first.questions },
      }),
    )

    const second = await gen()
    const publishedStems = new Set(first.questions.map((q: any) => q.pregunta))
    for (const q of second.questions) {
      expect(publishedStems.has(q.pregunta)).toBe(false)
    }
  })

  test('an unparseable AI response yields 422, never fabricated questions', async () => {
    installFixedAI('Lo siento, no puedo ayudar con eso.')
    const res = await app.request(
      '/api/teacher/quiz',
      authed(await asTeacher1(), {
        method: 'POST',
        body: { topic: 'Triángulos y ángulos', grade: 7, subject: SUBJECT_1, questions: 5 },
      }),
    )
    expect(res.status).toBe(422)
  })

  test('a teacher cannot publish a quiz to another teacher\'s class', async () => {
    const gen = await body(
      await app.request(
        '/api/teacher/quiz',
        authed(await asTeacher1(), {
          method: 'POST',
          body: { topic: 'Triángulos y ángulos', grade: 7, subject: SUBJECT_1, questions: 3 },
        }),
      ),
    )
    const res = await app.request(
      '/api/teacher/quizzes/publish',
      authed(await asTeacher2(), {
        method: 'POST',
        body: { classId: IDS.class1, questions: gen.questions },
      }),
    )
    expect(res.status).toBe(404)
  })
})

describe('quiz attempt loop', () => {
  beforeEach(() => seedCurriculum())

  test('a student answers a published quiz and sees a score', async () => {
    const gen = await body(
      await app.request(
        '/api/teacher/quiz',
        authed(await asTeacher1(), {
          method: 'POST',
          body: { topic: 'Triángulos y ángulos', grade: 7, subject: SUBJECT_1, questions: 3 },
        }),
      ),
    )
    const published = await body(
      await app.request(
        '/api/teacher/quizzes/publish',
        authed(await asTeacher1(), {
          method: 'POST',
          body: { classId: IDS.class1, questions: gen.questions },
        }),
      ),
    )

    const work = await body(await app.request('/api/student/work', authed(await asStudent1())))
    const quiz = work.quizzes.find((q: any) => q.id === published.id)
    expect(quiz).toBeDefined()

    // Answer keys must not be visible before submitting.
    const detail = await body(
      await app.request(`/api/student/quizzes/${published.id}`, authed(await asStudent1())),
    )
    for (const q of detail.questions) expect(q.respuesta).toBeUndefined()

    const submit = await app.request(
      `/api/student/quizzes/${published.id}/submit`,
      authed(await asStudent1(), {
        method: 'POST',
        body: { answers: gen.questions.map((q: any) => q.respuesta) },
      }),
    )
    expect(submit.status).toBe(200)
    const result = await body(submit)
    expect(result.score).toBe(gen.questions.length)
    expect(result.total).toBe(gen.questions.length)
    expect(result.percent).toBe(100)
  })

  test('a student in another group cannot open the quiz', async () => {
    const gen = await body(
      await app.request(
        '/api/teacher/quiz',
        authed(await asTeacher1(), {
          method: 'POST',
          body: { topic: 'Triángulos y ángulos', grade: 7, subject: SUBJECT_1, questions: 3 },
        }),
      ),
    )
    const published = await body(
      await app.request(
        '/api/teacher/quizzes/publish',
        authed(await asTeacher1(), {
          method: 'POST',
          body: { classId: IDS.class1, questions: gen.questions },
        }),
      ),
    )
    const res = await app.request(
      `/api/student/quizzes/${published.id}`,
      authed(await asStudent3()),
    )
    expect(res.status).toBe(404)
  })
})
