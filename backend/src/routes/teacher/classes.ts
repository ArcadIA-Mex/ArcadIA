import { Hono } from 'hono'
import { db } from '../../db/runtime'
import { requireRole, type AppEnv } from '../../middleware/auth'
import { newId } from '../../utils/id'
import { mexicoDayStart } from '../../utils/calendar'
import { normalizeSubject } from '../../services/subjects'

/** Class rosters, live monitor, per-class stats and activity, and per-student detail. */
export const classesRoutes = new Hono<AppEnv>()

// Classes
classesRoutes.get('/classes', async (c) => {
  const user = c.get('user')
  const weekAgo = Math.floor(Date.now() / 1000) - 7 * 86400

  const rows = (await db.query(`
    SELECT c.id, c.grade, c.group_name, c.subject, c.is_active, c.created_at,
           c.day_of_week, c.start_time, c.end_time,
           COUNT(DISTINCT u.id) as student_count
    FROM classes c
    LEFT JOIN users u ON u.school_id = c.school_id AND u.grade = c.grade
      AND u.group_name = c.group_name AND u.role = 'estudiante' AND u.is_active = 1
    WHERE c.teacher_id = ? AND c.is_active = 1
    GROUP BY c.id
    ORDER BY c.day_of_week, c.start_time
  `).all(user.sub)) as any[]

  // Attach weekly usage stats per class, scoped to the class subject
  const enriched = (await Promise.all(rows.map(async (cls: any) => {
    const weeklyRows = (await db.query(`
      SELECT COUNT(*) as prompts_week, COUNT(DISTINCT p.user_id) as active_week
      FROM prompt_logs p JOIN users u ON p.user_id = u.id
      WHERE p.school_id = ? AND u.grade = ? AND u.group_name = ?
        AND u.role = 'estudiante' AND p.created_at >= ?
        AND p.subject IS NOT NULL AND LOWER(p.subject) LIKE ?
    `).get(user.schoolId, cls.grade, cls.group_name, weekAgo, `%${cls.subject.toLowerCase().slice(0, 6)}%`)) as any
    return {
      ...cls,
      prompts_week: weeklyRows?.prompts_week ?? 0,
      active_week: weeklyRows?.active_week ?? 0,
    }
  })))

  return c.json(enriched)
})

classesRoutes.post('/classes', requireRole('admin'), async (c) => {
  const user = c.get('user')
  const body = await c.req.json().catch(() => null)
  if (!body?.grade || !body?.group_name || !body?.subject) {
    return c.json({ error: 'Grado, grupo y materia son requeridos' }, 400)
  }
  if (![6, 7, 8, 10, 11, 12].includes(Number(body.grade))) {
    return c.json({ error: 'Grado inválido' }, 400)
  }
  const id = newId()
  await db.run(`
    INSERT INTO classes (id, teacher_id, school_id, grade, group_name, subject)
    VALUES (?, ?, ?, ?, ?, ?)
  `, [id, user.sub, user.schoolId, Number(body.grade), String(body.group_name).trim(), String(body.subject).trim()])
  return c.json({ id }, 201)
})

// Monitor — live feed of student prompts (restricted to teacher's assigned classes + subjects)
classesRoutes.get('/monitor', async (c) => {
  const user = c.get('user')
  const classId = c.req.query('classId')
  let grade = c.req.query('grade')
  let group = c.req.query('group')
  const agent = c.req.query('agent')
  const requestedLimit = Number(c.req.query('limit') ?? 50)
  const limit = Number.isFinite(requestedLimit) && requestedLimit > 0 ? Math.max(1, Math.min(Math.floor(requestedLimit), 100)) : 50
  const paged = c.req.query('paged') === 'true'
  let cursor: { created_at: number; id: string } | undefined
  try {
    const raw = c.req.query('cursor')
    if (raw) {
      cursor = JSON.parse(raw)
      if (!cursor || !Number.isFinite(cursor.created_at) || typeof cursor.id !== 'string' || cursor.id.length > 200) throw new Error('Invalid cursor')
    }
  } catch { return c.json({ error: 'Invalid cursor' }, 400) }

  let selectedClass: any = null
  if (classId) {
    selectedClass = await db.query(`SELECT grade, group_name, subject FROM classes
      WHERE id = ? AND teacher_id = ? AND school_id = ? AND is_active = 1`)
      .get(classId, user.sub, user.schoolId) as any
    if (!selectedClass) return c.json({ error: 'Clase no encontrada' }, 404)
    grade = String(selectedClass.grade)
    group = selectedClass.group_name
  }

  // Build per-class subject map for post-filtering
  const teacherClasses = (await db.query(
    `SELECT grade, group_name, subject FROM classes WHERE teacher_id = ? AND is_active = 1`
  ).all(user.sub)) as any[]
  const classSubjectMap = new Map<string, string[]>()
  for (const cls of teacherClasses) {
    const key = `${cls.grade}-${cls.group_name}`
    if (!classSubjectMap.has(key)) classSubjectMap.set(key, [])
    classSubjectMap.get(key)!.push(cls.subject as string)
  }
  if (selectedClass) {
    classSubjectMap.set(`${selectedClass.grade}-${selectedClass.group_name}`, [selectedClass.subject])
  }

  let query = `
    SELECT p.id, p.agent, p.subject, p.prompt, p.response_preview, p.created_at,
           u.nombre, u.apellido, u.grade, u.group_name
    FROM prompt_logs p JOIN users u ON p.user_id = u.id
    WHERE p.school_id = ? AND u.role = 'estudiante'
    AND EXISTS (
      SELECT 1 FROM classes c
      WHERE c.teacher_id = ? AND c.grade = u.grade AND c.group_name = u.group_name AND c.is_active = 1
    )
  `
  const params: any[] = [user.schoolId, user.sub]

  if (grade) { query += ' AND u.grade = ?'; params.push(Number(grade)) }
  if (group) { query += ' AND u.group_name = ?'; params.push(group) }
  if (agent) { query += ' AND p.agent = ?'; params.push(agent) }
  // Bound historical alias matching; continue from the last scanned row even
  // when a batch contains no visible matches. Keyset paging avoids OFFSET scans.
  const matches: any[] = []
  let scanned = 0
  let exhausted = false
  while (scanned < 2000) {
    const boundary = cursor ? ' AND (p.created_at < ? OR (p.created_at = ? AND p.id < ?))' : ''
    const args = cursor ? [...params, cursor.created_at, cursor.created_at, cursor.id] : params
    const rows = await db.query(`${query}${boundary} ORDER BY p.created_at DESC, p.id DESC LIMIT 200`).all(...args) as any[]
    if (!rows.length) { exhausted = true; break }
    for (const row of rows) {
      scanned++
      const subjects = classSubjectMap.get(`${row.grade}-${row.group_name}`) ?? []
      if (row.subject && normalizeSubject(row.subject, subjects) !== null) {
        if (matches.length === limit) return c.json(paged ? {items:matches,nextCursor:JSON.stringify(cursor)} : matches)
        matches.push(row)
      }
      cursor = { created_at: row.created_at, id: row.id }
    }
    if (rows.length < 200) { exhausted = true; break }
  }
  return c.json(paged ? { items: matches, nextCursor: exhausted || !cursor ? null : JSON.stringify(cursor) } : matches)
})

// Aggregate each owned cohort once, regardless of subject or timetable rows.
classesRoutes.get('/class-stats-all', async (c) => {
  const user = c.get('user')
  const rows = await db.query(`
    SELECT u.grade, u.group_name, COUNT(DISTINCT u.id) AS "totalStudents",
      COUNT(DISTINCT p.user_id) AS "activeToday", COUNT(p.id) AS "promptsToday"
    FROM users u LEFT JOIN prompt_logs p ON p.user_id = u.id AND p.school_id = ? AND p.created_at >= ?
    WHERE u.school_id = ? AND u.role = 'estudiante' AND u.is_active = 1 AND EXISTS (
      SELECT 1 FROM classes c WHERE c.teacher_id = ? AND c.school_id = u.school_id
      AND c.grade = u.grade AND c.group_name = u.group_name AND c.is_active = 1)
    GROUP BY u.grade, u.group_name
  `).all(user.schoolId, mexicoDayStart(), user.schoolId, user.sub)
  return c.json(rows)
})

// Stats for a specific class — used by the teacher class activity panel
classesRoutes.get('/class-stats', async (c) => {
  const user = c.get('user')
  const grade = c.req.query('grade')
  const group = c.req.query('group')
  if (!grade || !group) return c.json({ error: 'grade and group required' }, 400)

  const ownsClass = (await db.query(
    `SELECT 1 FROM classes WHERE teacher_id = ? AND grade = ? AND group_name = ? AND is_active = 1`
  ).get(user.sub, Number(grade), group))
  if (!ownsClass) return c.json({ error: 'Acceso denegado' }, 403)

  const todayStart = mexicoDayStart()

  const totalStudents = ((await db.query(
    `SELECT COUNT(*) as cnt FROM users WHERE school_id = ? AND grade = ? AND group_name = ? AND role = 'estudiante' AND is_active = 1`
  ).get(user.schoolId, Number(grade), group)) as any)?.cnt ?? 0

  const activeToday = ((await db.query(
    `SELECT COUNT(DISTINCT p.user_id) as cnt FROM prompt_logs p JOIN users u ON p.user_id = u.id
     WHERE p.school_id = ? AND u.school_id = p.school_id AND u.is_active = 1 AND u.role = 'estudiante' AND u.grade = ? AND u.group_name = ? AND p.created_at >= ?`
  ).get(user.schoolId, Number(grade), group, todayStart)) as any)?.cnt ?? 0

  const promptsToday = ((await db.query(
    `SELECT COUNT(*) as cnt FROM prompt_logs p JOIN users u ON p.user_id = u.id
     WHERE p.school_id = ? AND u.school_id = p.school_id AND u.is_active = 1 AND u.role = 'estudiante' AND u.grade = ? AND u.group_name = ? AND p.created_at >= ?`
  ).get(user.schoolId, Number(grade), group, todayStart)) as any)?.cnt ?? 0

  return c.json({ totalStudents, activeToday, promptsToday })
})

// All prompts for a specific student (teacher's class only, scoped to teacher's subject)
classesRoutes.get('/student/:studentId/prompts', async (c) => {
  const user = c.get('user')
  const studentId = c.req.param('studentId')

  const student = (await db.query(
    `SELECT u.id, u.nombre, u.apellido, u.grade, u.group_name
     FROM users u WHERE u.id = ? AND u.school_id = ? AND u.role = 'estudiante'
     AND EXISTS (
       SELECT 1 FROM classes c
       WHERE c.teacher_id = ? AND c.grade = u.grade AND c.group_name = u.group_name AND c.is_active = 1
     )`
  ).get(studentId, user.schoolId, user.sub)) as any
  if (!student) return c.json({ error: 'Not found' }, 404)

  const teacherSubjects = ((await db.query(
    `SELECT subject FROM classes WHERE teacher_id = ? AND grade = ? AND group_name = ? AND is_active = 1`
  ).all(user.sub, student.grade, student.group_name)) as any[]).map(r => r.subject as string)

  const allPrompts = (await db.query(
    `SELECT id, agent, subject, prompt, response_preview, created_at
     FROM prompt_logs WHERE user_id = ? ORDER BY created_at DESC LIMIT 200`
  ).all(studentId)) as any[]

  const prompts = allPrompts.filter(p =>
    p.subject && normalizeSubject(p.subject, teacherSubjects) !== null
  ).slice(0, 50)

  return c.json({ student, prompts })
})

// Single class by id
classesRoutes.get('/classes/:id', async (c) => {
  const user = c.get('user')
  const id = c.req.param('id')
  const row = (await db.query(
    `SELECT c.id, c.grade, c.group_name, c.subject, c.is_active, c.created_at,
            COUNT(u.id) as student_count
     FROM classes c
     LEFT JOIN users u ON u.school_id = c.school_id AND u.grade = c.grade
       AND u.group_name = c.group_name AND u.role = 'estudiante' AND u.is_active = 1
     WHERE c.teacher_id = ? AND c.id = ?
     GROUP BY c.id`
  ).get(user.sub, id)) as any
  if (!row) return c.json({ error: 'Not found' }, 404)
  return c.json(row)
})

// Activity for a specific class (grade + group) — teacher must own this class, scoped to their subject
classesRoutes.get('/class-activity', async (c) => {
  const user = c.get('user')
  const grade = c.req.query('grade')
  const group = c.req.query('group')
  if (!grade || !group) return c.json({ error: 'grade and group required' }, 400)

  const teacherSubjectRows = (await db.query(
    `SELECT subject FROM classes WHERE teacher_id = ? AND grade = ? AND group_name = ? AND is_active = 1`
  ).all(user.sub, Number(grade), group)) as any[]
  if (teacherSubjectRows.length === 0) return c.json({ error: 'Acceso denegado' }, 403)

  const teacherSubjects = teacherSubjectRows.map((r: any) => r.subject as string)

  const allPrompts = (await db.query(
    `SELECT p.id, p.agent, p.subject, p.prompt, p.created_at, u.nombre, u.apellido
     FROM prompt_logs p JOIN users u ON p.user_id = u.id
     WHERE p.school_id = ? AND u.grade = ? AND u.group_name = ? AND u.role = 'estudiante'
     ORDER BY p.created_at DESC LIMIT 100`
  ).all(user.schoolId, Number(grade), group)) as any[]

  // Filter to only prompts matching this teacher's subject(s)
  const recentPrompts = allPrompts
    .filter(p => p.subject && normalizeSubject(p.subject, teacherSubjects) !== null)
    .slice(0, 20)

  // Aggregate agent usage from subject-scoped prompts
  const agentCounts = new Map<string, number>()
  for (const p of recentPrompts) agentCounts.set(p.agent, (agentCounts.get(p.agent) ?? 0) + 1)
  const agentUsage = Array.from(agentCounts.entries())
    .map(([agent, count]) => ({ agent, count }))
    .sort((a, b) => b.count - a.count)

  // Top subjects normalized to teacher's canonical subject names
  const subjectCounts = new Map<string, number>()
  for (const p of recentPrompts) {
    if (!p.subject) continue
    const ns = normalizeSubject(p.subject, teacherSubjects) ?? p.subject
    subjectCounts.set(ns, (subjectCounts.get(ns) ?? 0) + 1)
  }
  const topSubjects = Array.from(subjectCounts.entries())
    .map(([subject, count]) => ({ subject, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5)

  return c.json({ recentPrompts, agentUsage, topSubjects })
})

// Single student detail for teacher view — teacher must have a class for this student's grade/group
// All stats are scoped to the teacher's subject(s) for that class
classesRoutes.get('/student/:studentId', async (c) => {
  const user = c.get('user')
  const studentId = c.req.param('studentId')

  const studentInfo = (await db.query(
    `SELECT u.id, u.nombre, u.apellido, u.grade, u.group_name
     FROM users u WHERE u.id = ? AND u.school_id = ? AND u.role = 'estudiante'
     AND EXISTS (
       SELECT 1 FROM classes c
       WHERE c.teacher_id = ? AND c.grade = u.grade AND c.group_name = u.group_name AND c.is_active = 1
     )`
  ).get(studentId, user.schoolId, user.sub)) as any

  if (!studentInfo) return c.json({ error: 'Not found' }, 404)

  const teacherSubjects = ((await db.query(
    `SELECT subject FROM classes WHERE teacher_id = ? AND grade = ? AND group_name = ? AND is_active = 1`
  ).all(user.sub, studentInfo.grade, studentInfo.group_name)) as any[]).map(r => r.subject as string)

  // Fetch all prompts for this student then filter by teacher's subject
  const todayStart = mexicoDayStart()
  const allPrompts = (await db.query(
    `SELECT subject, created_at, ${db.day("created_at")} as day
     FROM prompt_logs WHERE user_id = ? ORDER BY created_at DESC`
  ).all(studentId)) as any[]

  const scopedPrompts = allPrompts.filter(p =>
    p.subject && normalizeSubject(p.subject, teacherSubjects) !== null
  )

  const promptsToday = scopedPrompts.filter(p => p.created_at >= todayStart).length
  const totalPrompts = scopedPrompts.length
  const sessions = new Set(scopedPrompts.map(p => p.day)).size

  const subjectCounts = new Map<string, number>()
  for (const p of scopedPrompts) {
    if (!p.subject) continue
    const ns = normalizeSubject(p.subject, teacherSubjects) ?? p.subject
    subjectCounts.set(ns, (subjectCounts.get(ns) ?? 0) + 1)
  }
  const subjects = Array.from(subjectCounts.entries())
    .map(([subject, count]) => ({ subject, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6)

  const lastActive = scopedPrompts[0]?.created_at ?? null

  // This teacher's assignments for the student's class, with the student's own submission.
  const rows = (await db.query(`
    SELECT pa.id, pa.title, pa.subject, pa.due_at, pa.max_score, pa.created_at,
           s.id AS submission_id, s.submitted_at, s.released, s.score, s.ai_score
    FROM published_assignments pa
    LEFT JOIN assignment_submissions s ON s.assignment_id = pa.id AND s.student_id = ?
    WHERE pa.teacher_id = ? AND pa.school_id = ? AND pa.grade = ? AND pa.group_name = ?
    ORDER BY COALESCE(pa.due_at, pa.created_at) DESC
    LIMIT 100
  `).all(studentId, user.sub, user.schoolId, studentInfo.grade, studentInfo.group_name)) as any[]
  const assignments = studentAssignments(rows, Math.floor(Date.now() / 1000))

  return c.json({ ...studentInfo, promptsToday, totalPrompts, sessions, subjects, lastActive, assignments, assignmentSummary: assignmentSummary(assignments) })
})

type StudentAssignment = {
  id: string; title: string; subject: string; due_at: number | null; max_score: number
  submitted_at: number | null; late: boolean
  status: 'missing' | 'not_submitted' | 'submitted' | 'graded'
  /** Released grade only; drafts stay private to the review screen. */
  score: number | null
}

export function studentAssignments(rows: any[], now: number): StudentAssignment[] {
  return rows.map(row => {
    const submitted = row.submission_id != null
    const released = submitted && Number(row.released) === 1
    return {
      id: row.id, title: row.title, subject: row.subject, due_at: row.due_at ?? null, max_score: Number(row.max_score) || 100,
      submitted_at: submitted ? row.submitted_at ?? null : null,
      late: submitted && row.due_at != null && row.submitted_at != null && row.submitted_at > row.due_at,
      status: released ? 'graded' : submitted ? 'submitted' : row.due_at != null && row.due_at < now ? 'missing' : 'not_submitted',
      score: released && row.score != null ? Number(row.score) : null,
    }
  })
}

export function assignmentSummary(items: StudentAssignment[]) {
  const graded = items.filter(item => item.status === 'graded' && item.score != null)
  const percents = graded.map(item => item.score! / item.max_score * 100)
  return {
    assigned: items.length,
    submitted: items.filter(item => item.status === 'submitted' || item.status === 'graded').length,
    late: items.filter(item => item.late).length,
    missing: items.filter(item => item.status === 'missing').length,
    awaitingReview: items.filter(item => item.status === 'submitted').length,
    graded: graded.length,
    /** Mean of released grades as a percentage of each assignment's maximum. */
    average: percents.length ? Math.round(percents.reduce((sum, p) => sum + p, 0) / percents.length * 10) / 10 : null,
  }
}

// Student stats for a class — teacher must own this class
classesRoutes.get('/students/:grade/:group', async (c) => {
  const user = c.get('user')
  const { grade, group } = c.req.param()
  const dayStart = Math.floor(Date.now() / 1000) - 86400

  const ownsClass = (await db.query(
    `SELECT 1 FROM classes WHERE teacher_id = ? AND grade = ? AND group_name = ? AND is_active = 1`
  ).get(user.sub, Number(grade), group))
  if (!ownsClass) return c.json({ error: 'Acceso denegado' }, 403)

  const students = (await db.query(`
    SELECT u.id, u.nombre, u.apellido,
           COUNT(p.id) as prompts_today,
           MAX(p.created_at) as last_activity,
           (SELECT MAX(pl.created_at) FROM prompt_logs pl WHERE pl.user_id = u.id) as last_seen
    FROM users u
    LEFT JOIN prompt_logs p ON p.user_id = u.id AND p.created_at >= ?
    WHERE u.school_id = ? AND u.grade = ? AND u.group_name = ? AND u.role = 'estudiante' AND u.is_active = 1
    GROUP BY u.id
    ORDER BY u.apellido, u.nombre
  `).all(dayStart, user.schoolId, Number(grade), group)) as any[]

  return c.json(students)
})
