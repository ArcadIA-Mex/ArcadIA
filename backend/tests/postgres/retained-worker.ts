// Explicit, local-only smoke test of a transferred snapshot. All workflow writes roll back.
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'

const url = new URL(process.env.ARCADIA_IMPORT_DATABASE_URL ?? '')
if (!['postgres:', 'postgresql:'].includes(url.protocol) ||
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    !/^\/[a-z0-9_]+_rehearsal$/.test(url.pathname) || url.search || url.hash) {
  throw new Error('Only an explicitly selected local _rehearsal database is allowed.')
}
process.env.DATABASE_URL = url.toString()
process.env.DATABASE_ENGINE = 'postgres'
process.env.NODE_ENV = 'test'
process.env.JWT_SECRET = randomBytes(32).toString('hex')
delete process.env.OPENAI_API_KEY
delete process.env.OPENROUTER_API_KEY

const { db, initializeDatabase, withTransaction, closeDatabase } = await import('../../src/db/runtime')
const { app } = await import('../../src/index')
const { signAccessToken } = await import('../../src/utils/jwt')
const { installDefaultAI } = await import('../helpers/ai')
installDefaultAI()
let requests = 0
const roleCounts: Record<string, number> = {}
const tokenCache = new Map<string, string>()
async function token(user: any) {
  if (!tokenCache.has(user.id)) tokenCache.set(user.id, await signAccessToken({
    sub: user.id, role: user.role, schoolId: user.school_id,
    grade: user.grade ?? undefined, groupName: user.group_name ?? undefined,
  }))
  return tokenCache.get(user.id)!
}
async function request(user: any, path: string, method = 'GET', body?: unknown, status = 200) {
  const response = await app.request(path, {
    method,
    headers: { Authorization: `Bearer ${await token(user)}`, 'Content-Type': 'application/json',
      'X-Forwarded-For': `rehearsal-${++requests}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  assert.equal(response.status, status, `Local workflow request ${requests} failed (${method}; response contents omitted)`)
  return response.json() as Promise<any>
}
const rollback = new Error('intentional retained-workflow rollback')
try {
  await initializeDatabase()
  try {
    await withTransaction(async () => {
      const users = await db.query('SELECT id,role,school_id,grade,group_name FROM users WHERE is_active=1').all()
      assert.ok(users.length > 0, 'Transferred users required')
      for (const user of users) {
        roleCounts[user.role] = (roleCounts[user.role] ?? 0) + 1
        const me = await request(user, '/api/auth/me')
        assert.equal(me.id, user.id)
        const paths = user.role === 'admin'
          ? ['users', 'invite-codes', 'analytics', 'teacher-stats', 'classes', 'rag-status']
          : user.role === 'docente'
            ? ['classes', 'monitor', 'trends', 'limits', 'concepts', 'quizzes', 'quiz-history', 'assignments', 'dashboard', 'bulk-grade/sessions']
            : ['limits', 'books', 'history', 'stats', 'schedule', 'work', 'quiz-history']
        const prefix = user.role === 'docente' ? 'teacher' : user.role === 'estudiante' ? 'student' : 'admin'
        for (const path of paths) await request(user, `/api/${prefix}/${path}`)
      }
      const match = await db.query(`SELECT c.*, st.id AS student_id FROM classes c
        JOIN users teacher ON teacher.id=c.teacher_id AND teacher.is_active=1
        JOIN users st ON st.school_id=c.school_id AND st.grade=c.grade AND st.group_name=c.group_name
        WHERE c.is_active=1 AND st.role='estudiante' AND st.is_active=1 LIMIT 1`).get()
      assert.ok(match, 'A retained class with an active teacher and student is required')
      const teacher = users.find(user => user.id === match.teacher_id)!
      const student = users.find(user => user.id === match.student_id)!
      const admin = users.find(user => user.role === 'admin' && user.school_id === match.school_id)!
      assert.ok(teacher && student && admin)
      await request(student, '/api/admin/users', 'GET', undefined, 403)
      await request(teacher, `/api/teacher/classes/${match.id}`)
      await request(teacher, `/api/teacher/class-stats?grade=${match.grade}&group=${encodeURIComponent(match.group_name)}`)
      await request(teacher, `/api/teacher/curriculum?classId=${match.id}`)
      await request(student, `/api/student/toc/${encodeURIComponent(match.subject)}`)
      const chunks = await db.query('SELECT grade,subject FROM pdf_chunks GROUP BY grade,subject').all()
      const { searchChunksForSubject } = await import('../../src/services/rag')
      let matches = 0
      for (const scope of chunks) {
        const result = await searchChunksForSubject('historia ciencia vida', scope.grade, scope.subject, 3)
        assert.ok(result.every(row => row.grade === scope.grade && row.subject === scope.subject))
        matches += result.length
      }
      assert.ok(matches > 0, 'Retained curriculum must be searchable')
      const quiz = await request(teacher, '/api/teacher/quizzes/publish', 'POST', {
        classId: match.id, questions: [{ pregunta: '2 + 2', opciones: ['3', '4'], respuesta: '4' }],
      }, 201)
      await request(student, `/api/student/quizzes/${quiz.id}`)
      const attempt = await request(student, `/api/student/quizzes/${quiz.id}/submit`, 'POST', { answers: ['4'] })
      assert.equal(attempt.score, 1)
      await request(student, `/api/student/quizzes/${quiz.id}/submit`, 'POST', { answers: ['4'] }, 409)
      const assignment = await request(teacher, '/api/teacher/assignments', 'POST', {
        classId: match.id, instructions: 'Local rehearsal only', assignmentType: 'qa', maxScore: 20.5,
        autoRelease: true, questions: [{ type: 'true_false', text: 'True?', answer: 'true', points: 2.5 }],
      }, 201)
      await request(student, `/api/student/assignments/${assignment.id}/submit`, 'POST', { answers: ['true'] }, 201)
      const detail = await request(student, `/api/student/assignments/${assignment.id}`)
      assert.equal(detail.max_score, 20.5)
      assert.equal(detail.score, 2.5)
      await request(teacher, `/api/teacher/assignments/${assignment.id}/submissions`)
      await request(teacher, `/api/teacher/assignments/${assignment.id}/csv`)
      const submission = await db.query('SELECT id FROM assignment_submissions WHERE assignment_id=?').get(assignment.id)
      await request(teacher, `/api/teacher/assignments/submissions/${submission.id}`, 'PATCH', { score: 18, feedback: 'Local rehearsal' })
      assert.equal((await request(student, `/api/student/assignments/${assignment.id}`)).score, 18)
      await request(teacher, `/api/teacher/class-notes/${match.id}`, 'PUT', { note_date: '2099-12-31', content: 'Local rehearsal' }, 201)
      const attachment = await request(teacher, `/api/teacher/class-notes/${match.id}/files`, 'POST', {
        note_date: '2099-12-31', filename: 'test.txt', mime_type: 'text/plain', file_data: 'VGVzdA==',
      }, 201)
      assert.equal((await request(teacher, `/api/teacher/class-note-files/${attachment.id}`)).file_data, 'VGVzdA==')
      await request(teacher, `/api/teacher/class-note-files/${attachment.id}`, 'DELETE')
      const bulk = await request(teacher, '/api/teacher/bulk-grade/sessions', 'POST', {
        title: 'Local rehearsal', rubric: 'Local rehearsal', maxScore: 20.5,
      }, 201)
      await request(teacher, `/api/teacher/bulk-grade/sessions/${bulk.id}`)
      await request(teacher, `/api/teacher/bulk-grade/sessions/${bulk.id}/csv`)
      await request(teacher, `/api/teacher/bulk-grade/sessions/${bulk.id}`, 'DELETE')
      const invitation = await request(admin, '/api/admin/invite-codes', 'POST', {
        role: 'estudiante', grade: match.grade, group_name: match.group_name,
      }, 201)
      const email = `rehearsal-${randomUUID()}@invalid`
      const password = randomBytes(24).toString('hex')
      const registration = await request(student, '/api/auth/register', 'POST', {
        code: invitation.codes[0], email, password, nombre: 'Local', apellido: 'Rehearsal',
      }, 201)
      assert.ok(registration.token)
      assert.ok((await request(student, '/api/auth/login', 'POST', { email, password })).token)
      const placeholder = await db.query("SELECT email FROM users WHERE password_hash='!disabled-migration-placeholder' AND is_active=0").get()
      assert.ok(placeholder, 'Approved disabled placeholder is present')
      await request(student, '/api/auth/login', 'POST', { email: placeholder.email, password: 'not-a-password' }, 401)
      await request(teacher, `/api/teacher/assignments/${assignment.id}`, 'DELETE')
      await request(teacher, `/api/teacher/quizzes/${quiz.id}`, 'DELETE')
      throw rollback
    })
  } catch (error) {
    if (error !== rollback) throw error
  }
  console.log(JSON.stringify({ passed: true, requests, activeUsersByRole: roleCounts, workflowWritesRolledBack: true, aiMocked: true }))
} finally {
  await closeDatabase()
}
