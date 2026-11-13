import { Hono } from 'hono'
import { adminFeatureUsageRoutes } from './featureUsage'
import { db, isPostgres } from '../db/runtime'
import { authMiddleware, requireRole, type AppEnv } from '../middleware/auth'
import { hashPassword } from '../utils/crypto'
import { newId, newInviteCode } from '../utils/id'
import { log } from '../utils/logger'

export const adminRoutes = new Hono<AppEnv>()
adminRoutes.use('*', authMiddleware)
adminRoutes.use('*', requireRole('admin'))
adminRoutes.route('/', adminFeatureUsageRoutes)

// Users
adminRoutes.get('/users', async (c) => {
  const user = c.get('user')
  const role = c.req.query('role')
  let q = 'SELECT id, email, nombre, apellido, role, grade, group_name, is_active, created_at, last_login FROM users WHERE school_id = ?'
  const params: any[] = [user.schoolId]
  if (role) { q += ' AND role = ?'; params.push(role) }
  q += ' ORDER BY role, apellido, nombre'
  return c.json((await db.query(q).all(...params)))
})

adminRoutes.post('/users', async (c) => {
  const user = c.get('user')
  const body = await c.req.json().catch(() => null)
  if (!body?.email || !body?.password || !body?.nombre || !body?.apellido || !body?.role) {
    return c.json({ error: 'Todos los campos son requeridos' }, 400)
  }
  if (!['estudiante', 'docente', 'admin'].includes(body.role)) {
    return c.json({ error: 'Rol inválido' }, 400)
  }
  if (body.role === 'estudiante' && !body.grade) {
    return c.json({ error: 'Grado requerido para estudiantes' }, 400)
  }
  if (String(body.password).length < 8) return c.json({ error: 'Contraseña muy corta' }, 400)
  if (body.role === 'estudiante' && (![6, 7, 8, 10, 11, 12].includes(Number(body.grade)) || !/^[A-Z0-9]{1,3}$/.test(String(body.group_name ?? '').trim().toUpperCase()))) {
    return c.json({ error: 'Grado o grupo inválido' }, 400)
  }

  const email = String(body.email).toLowerCase().trim()
  if ((await db.query('SELECT id FROM users WHERE email = ?').get(email))) {
    return c.json({ error: 'El email ya está registrado' }, 409)
  }

  const id = newId()
  const hash = await hashPassword(String(body.password))
  await db.run(`
    INSERT INTO users (id, email, password_hash, nombre, apellido, role, grade, group_name, school_id, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `, [id, email, hash, String(body.nombre).trim(), String(body.apellido).trim(),
      body.role, body.grade ? Number(body.grade) : null,
      body.group_name ? String(body.group_name).trim().toUpperCase() : null,
      user.schoolId, user.sub])

  return c.json({ id }, 201)
})

adminRoutes.patch('/users/:id', async (c) => {
  const user = c.get('user')
  const { id } = c.req.param()
  const body = await c.req.json().catch(() => null)
  if (!body) return c.json({ error: 'Datos requeridos' }, 400)

  const target = (await db.query('SELECT id FROM users WHERE id = ? AND school_id = ?').get(id, user.schoolId))
  if (!target) return c.json({ error: 'Usuario no encontrado' }, 404)
  if (body.password && String(body.password).length < 8) return c.json({ error: 'Contraseña muy corta' }, 400)

  if (body.is_active !== undefined) {
    await db.run('UPDATE users SET is_active = ? WHERE id = ?', [body.is_active ? 1 : 0, id])
    if (!body.is_active) await db.run('DELETE FROM sessions WHERE user_id = ?', [id])
  }
  if (body.password) {
    if (String(body.password).length < 8) return c.json({ error: 'Contraseña muy corta' }, 400)
    const hash = await hashPassword(String(body.password))
    await db.run('UPDATE users SET password_hash = ? WHERE id = ?', [hash, id])
  }
  return c.json({ ok: true })
})

// School-wide and class-level AI question limits. These are administrative
// controls because they affect every student in a class, regardless of which
// teacher is currently assigned to it.
adminRoutes.get('/limits', async (c) => {
  const user = c.get('user')
  const gradeQ = c.req.query('grade')
  const groupQ = c.req.query('group')
  const params: any[] = [user.schoolId]
  let scope = ''
  if (gradeQ !== undefined) { scope += ' AND grade = ?'; params.push(Number(gradeQ)) }
  if (groupQ !== undefined) { scope += ' AND group_name = ?'; params.push(groupQ) }
  const rows = (await db.query(`
    SELECT id, grade, group_name, daily_limit, busca_daily_limit, is_enabled, updated_at
    FROM prompt_limits
    WHERE school_id = ? AND student_id IS NULL${scope}
    ORDER BY grade, group_name
  `).all(...params)) as any[]
  return c.json(rows)
})

adminRoutes.put('/limits', async (c) => {
  const user = c.get('user')
  const body = await c.req.json().catch(() => null)
  if (!body) return c.json({ error: 'Datos requeridos' }, 400)

  const grade = body.grade == null || body.grade === '' ? null : Number(body.grade)
  const groupName = body.groupName == null || body.groupName === '' ? null : String(body.groupName).trim().toUpperCase()
  if (grade == null && groupName == null) return c.json({ error: 'Se requiere grado o grupo' }, 400)
  if (grade != null && ![6, 7, 8, 10, 11, 12].includes(grade)) return c.json({ error: 'Grado inválido' }, 400)
  if (groupName != null && !/^[A-Z0-9]{1,3}$/.test(groupName)) return c.json({ error: 'Grupo inválido' }, 400)

  const dailyLimit = Number(body.dailyLimit)
  const buscaDailyLimit = Number(body.buscaDailyLimit)
  if (![dailyLimit, buscaDailyLimit].every(Number.isInteger) || dailyLimit < 1 || dailyLimit > 200 || buscaDailyLimit < 1 || buscaDailyLimit > 200) {
    return c.json({ error: 'Los límites deben ser enteros entre 1 y 200' }, 400)
  }

  const existing = (await db.query(`
    SELECT id FROM prompt_limits
    WHERE school_id = ? AND student_id IS NULL
      AND (grade = ? OR (grade IS NULL AND ? IS NULL))
      AND (group_name = ? OR (group_name IS NULL AND ? IS NULL))
  `).get(user.schoolId, grade, grade, groupName, groupName)) as any
  const enabled = body.isEnabled === false ? 0 : 1
  if (existing) {
    await db.run(`
      UPDATE prompt_limits SET daily_limit = ?, busca_daily_limit = ?, is_enabled = ?, updated_by = ?, updated_at = ${db.now}
      WHERE id = ? AND school_id = ?
    `, [dailyLimit, buscaDailyLimit, enabled, user.sub, existing.id, user.schoolId])
    return c.json({ id: existing.id, updated: true })
  }

  const id = newId()
  await db.run(`
    INSERT INTO prompt_limits (id, school_id, grade, group_name, daily_limit, busca_daily_limit, is_enabled, updated_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `, [id, user.schoolId, grade, groupName, dailyLimit, buscaDailyLimit, enabled, user.sub])
  return c.json({ id, updated: false }, 201)
})

// Invite codes
adminRoutes.get('/invite-codes', async (c) => {
  const user = c.get('user')
  const rows = (await db.query(`
    SELECT ic.*, u.nombre || ' ' || u.apellido as created_by_name
    FROM invite_codes ic LEFT JOIN users u ON ic.created_by = u.id
    WHERE ic.school_id = ?
    ORDER BY ic.created_at DESC LIMIT 100
  `).all(user.schoolId)) as any[]
  return c.json(rows)
})

adminRoutes.post('/invite-codes', async (c) => {
  const user = c.get('user')
  const body = await c.req.json().catch(() => null)
  if (!body?.role) return c.json({ error: 'Rol requerido' }, 400)
  if (!['estudiante', 'docente', 'admin'].includes(body.role)) {
    return c.json({ error: 'Rol inválido' }, 400)
  }

  const count = Math.min(Math.max(Number(body.count ?? 1), 1), 50)
  const daysValid = Math.min(Math.max(Number(body.daysValid ?? 30), 1), 365)
  const expiresAt = Math.floor(Date.now() / 1000) + daysValid * 86400

  const codes: string[] = []
  for (let i = 0; i < count; i++) {
    const code = newInviteCode()
    await db.run(`
      INSERT INTO invite_codes (code, role, grade, group_name, school_id, created_by, expires_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `, [code, body.role, body.grade ? Number(body.grade) : null,
        body.group_name ? String(body.group_name).trim() : null,
        user.schoolId, user.sub, expiresAt])
    codes.push(code)
  }

  return c.json({ codes }, 201)
})

// Analytics overview
adminRoutes.get('/analytics', async (c) => {
  const user = c.get('user')
  const days = Math.min(Number(c.req.query('days') ?? 30), 90)
  const since = Math.floor(Date.now() / 1000) - days * 86400

  const totals = (await db.query(`
    SELECT
      (SELECT COUNT(*) FROM users WHERE school_id = ? AND role = 'estudiante' AND is_active = 1) as total_students,
      (SELECT COUNT(*) FROM users WHERE school_id = ? AND role = 'docente' AND is_active = 1) as total_teachers,
      (SELECT COUNT(*) FROM prompt_logs WHERE school_id = ? AND created_at >= ?) as total_prompts,
      (SELECT COUNT(DISTINCT user_id) FROM prompt_logs WHERE school_id = ? AND created_at >= ?) as active_users
  `).get(user.schoolId, user.schoolId, user.schoolId, since, user.schoolId, since)) as any

  const byGrade = (await db.query(`
    SELECT u.grade, COUNT(p.id) as prompts, COUNT(DISTINCT p.user_id) as active_students
    FROM prompt_logs p JOIN users u ON p.user_id = u.id
    WHERE p.school_id = ? AND p.created_at >= ?
    GROUP BY u.grade ORDER BY u.grade
  `).all(user.schoolId, since)) as any[]

  const byAgent = (await db.query(`
    SELECT agent, COUNT(*) as count
    FROM prompt_logs WHERE school_id = ? AND created_at >= ?
    GROUP BY agent ORDER BY count DESC
  `).all(user.schoolId, since)) as any[]

  const topGroups = (await db.query(`
    SELECT u.grade, u.group_name, COUNT(p.id) as prompts,
           COUNT(DISTINCT p.user_id) as active_students
    FROM prompt_logs p JOIN users u ON p.user_id = u.id
    WHERE p.school_id = ? AND p.created_at >= ?
    GROUP BY u.grade, u.group_name
    ORDER BY prompts DESC LIMIT 10
  `).all(user.schoolId, since)) as any[]

  const ragStatus = (await db.query(`
    SELECT grade, COUNT(*) as chunks, COUNT(DISTINCT subject) as subjects
    FROM pdf_chunks GROUP BY grade ORDER BY grade
  `).all()) as any[]

  return c.json({ totals, byGrade, byAgent, topGroups, ragStatus, days })
})

// Per-teacher stats
adminRoutes.get('/teacher-stats', async (c) => {
  const user = c.get('user')
  const since = Math.floor(Date.now() / 1000) - 30 * 86400

  const teachers = (await db.query(`
    SELECT u.id, u.nombre, u.apellido,
      (SELECT COUNT(*) FROM classes WHERE teacher_id = u.id AND is_active = 1) as class_count,
      (
        SELECT COUNT(DISTINCT st.id) FROM users st
        JOIN classes c ON c.school_id = st.school_id AND c.grade = st.grade AND c.group_name = st.group_name
        WHERE c.teacher_id = u.id AND c.is_active = 1 AND st.role = 'estudiante' AND st.is_active = 1
      ) as student_count,
      (
        SELECT COUNT(*) FROM prompt_logs p
        JOIN users st ON p.user_id = st.id
        JOIN classes c ON c.school_id = st.school_id AND c.grade = st.grade AND c.group_name = st.group_name
        WHERE c.teacher_id = u.id AND c.is_active = 1 AND p.created_at >= ?
      ) as prompts_30d,
      (
        SELECT COUNT(DISTINCT p.user_id) FROM prompt_logs p
        JOIN users st ON p.user_id = st.id
        JOIN classes c ON c.school_id = st.school_id AND c.grade = st.grade AND c.group_name = st.group_name
        WHERE c.teacher_id = u.id AND c.is_active = 1 AND p.created_at >= ?
      ) as active_students_30d
    FROM users u
    WHERE u.school_id = ? AND u.role = 'docente' AND u.is_active = 1
    ORDER BY u.apellido, u.nombre
  `).all(since, since, user.schoolId)) as any[]

  return c.json(teachers)
})

// Class assignments — admin creates/removes teacher↔class links
adminRoutes.get('/classes', async (c) => {
  const user = c.get('user')
  const rows = (await db.query(`
    SELECT c.id, c.grade, c.group_name, c.subject, c.is_active, c.created_at,
           c.day_of_week, c.start_time, c.end_time,
           u.id as teacher_id, u.nombre as teacher_nombre, u.apellido as teacher_apellido,
           (SELECT COUNT(*) FROM users st
            WHERE st.school_id = c.school_id AND st.grade = c.grade
              AND st.group_name = c.group_name AND st.role = 'estudiante' AND st.is_active = 1
           ) as student_count
    FROM classes c JOIN users u ON c.teacher_id = u.id
    WHERE c.school_id = ?
    ORDER BY c.grade, c.group_name, u.apellido
  `).all(user.schoolId)) as any[]
  return c.json(rows)
})

adminRoutes.post('/classes', async (c) => {
  const user = c.get('user')
  const body = await c.req.json().catch(() => null)
  if (!body?.teacher_id || !body?.grade || !body?.group_name || !body?.subject) {
    return c.json({ error: 'teacher_id, grade, group_name y subject son requeridos' }, 400)
  }
  if (![6, 7, 8, 10, 11, 12].includes(Number(body.grade))) {
    return c.json({ error: 'Grado inválido' }, 400)
  }
  if (!/^[A-Z0-9]{1,3}$/.test(String(body.group_name).trim().toUpperCase()) || !String(body.subject).trim()) {
    return c.json({ error: 'Grupo o materia inválidos' }, 400)
  }

  const teacherExists = (await db.query(
    `SELECT id FROM users WHERE id = ? AND school_id = ? AND role = 'docente' AND is_active = 1`
  ).get(body.teacher_id, user.schoolId))
  if (!teacherExists) return c.json({ error: 'Docente no encontrado' }, 404)

  const duplicate = (await db.query(
    `SELECT id FROM classes WHERE teacher_id = ? AND grade = ? AND group_name = ? AND subject = ? AND is_active = 1`
  ).get(body.teacher_id, Number(body.grade), String(body.group_name).trim().toUpperCase(), String(body.subject).trim()))
  if (duplicate) return c.json({ error: 'Este docente ya tiene asignada esa materia para ese grado y sección' }, 409)

  const id = newId()
  await db.run(
    `INSERT INTO classes (id, teacher_id, school_id, grade, group_name, subject) VALUES (?, ?, ?, ?, ?, ?)`,
    [id, body.teacher_id, user.schoolId, Number(body.grade),
     String(body.group_name).trim().toUpperCase(), String(body.subject).trim()]
  )
  return c.json({ id }, 201)
})

adminRoutes.patch('/classes/:id/schedule', async (c) => {
  const user = c.get('user')
  const { id } = c.req.param()
  const body = await c.req.json().catch(() => null)
  const cls = (await db.query(`SELECT id, teacher_id FROM classes WHERE id = ? AND school_id = ?`).get(id, user.schoolId)) as any
  if (!cls) return c.json({ error: 'Clase no encontrada' }, 404)
  if (!body) return c.json({ error: 'Horario requerido' }, 400)
  const clearing = body.day_of_week == null && body.start_time == null && body.end_time == null
  const validTime = (value: unknown) => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
  if (!clearing && (!Number.isInteger(body.day_of_week) || body.day_of_week < 0 || body.day_of_week > 6 ||
      !validTime(body.start_time) || !validTime(body.end_time) || body.start_time >= body.end_time)) {
    return c.json({ error: 'Horario inválido: la hora final debe ser posterior a la inicial' }, 400)
  }

  // Conflict check: same teacher, same day, overlapping time
  if (!clearing) {
    const newStart = String(body.start_time)
    const newEnd = body.end_time ? String(body.end_time) : '23:59'
    const conflict = (await db.query(`
      SELECT subject FROM classes
      WHERE teacher_id = ? AND id != ? AND is_active = 1
        AND day_of_week = ? AND start_time IS NOT NULL
        AND start_time < ? AND COALESCE(end_time, '23:59') > ?
    `).get(cls.teacher_id, id, body.day_of_week, newEnd, newStart)) as any
    if (conflict) {
      return c.json({ error: `Conflicto con "${conflict.subject}" — ese horario ya está ocupado` }, 409)
    }
  }

  await db.run(
    `UPDATE classes SET day_of_week = ?, start_time = ?, end_time = ? WHERE id = ?`,
    [body?.day_of_week ?? null, body?.start_time ?? null, body?.end_time ?? null, id]
  )
  return c.json({ ok: true })
})

adminRoutes.delete('/classes/:id', async (c) => {
  const user = c.get('user')
  const { id } = c.req.param()
  const cls = (await db.query(`SELECT id FROM classes WHERE id = ? AND school_id = ?`).get(id, user.schoolId))
  if (!cls) return c.json({ error: 'Clase no encontrada' }, 404)
  await db.run('DELETE FROM classes WHERE id = ?', [id])
  return c.json({ ok: true })
})

// RAG ingest status
adminRoutes.get('/rag-status', async (c) => {
  const rows = (await db.query(`
    SELECT grade, subject, book_title, COUNT(*) as chunk_count
    FROM pdf_chunks GROUP BY grade, subject, book_title
    ORDER BY grade, subject
  `).all()) as any[]
  return c.json(rows)
})

// Rebuild FTS5 index from pdf_chunks content table
adminRoutes.post('/rebuild-fts', async (c) => {
  try {
    if (!isPostgres) await db.run("INSERT INTO pdf_chunks_fts(pdf_chunks_fts) VALUES('rebuild')")
    const row = (await db.query(isPostgres ? "SELECT COUNT(*) as cnt FROM pdf_chunks" : "SELECT COUNT(*) as cnt FROM pdf_chunks_fts").get()) as any
    return c.json({ ok: true, ftsRows: row?.cnt ?? 0 })
  } catch (err: any) {
    log.error('admin.rebuild_fts_failed', { error: err })
    return c.json({ ok: false, error: String(err?.message ?? err) }, 500)
  }
})

/**
 * Force a full re-import of the SEP curriculum indices, bypassing the
 * boot-time gate.
 *
 * `importBundledContent()` on server start only reimports when a grade has
 * zero `toc_items` rows, or when `schema_meta.curriculum_version` is behind
 * the code's version. Once that marker matches — which it does immediately
 * after the first successful run — a database that picked up a bad
 * INDEX_GRADE*_PATH (pointing at a missing or wrong folder) stays broken until
 * someone reaches in manually. This is that manual path: an admin fixes the
 * env var or the source files, then hits this endpoint instead of needing to
 * bump a version constant and restart.
 */
adminRoutes.post('/reimport-indices', async (c) => {
  const body = await c.req.json().catch(() => ({}))
  const grades = Array.isArray(body?.grades) && body.grades.length > 0
    ? body.grades.map((g: unknown) => Number(g)).filter((g: number) => [6, 7, 8, 10, 11, 12].includes(g))
    : undefined // undefined ⇒ importAllIndices's own default: every configured grade

  try {
    const { importAllIndices } = await import('../services/indexImport')
    const imported = await importAllIndices(grades)

    // Chunk↔unit binding depends on toc_items page ranges, so it has to
    // re-run whenever the indices change underneath it — same as at boot.
    const { bindChunksToUnits } = await import('../services/chunkBinding')
    const bound = (await bindChunksToUnits())

    const perGrade = (await db.query(
      'SELECT grade, COUNT(*) as toc_rows, COUNT(DISTINCT discipline) as disciplines FROM toc_items GROUP BY grade ORDER BY grade',
    ).all()) as any[]

    return c.json({ ok: true, entriesImported: imported, bound, perGrade })
  } catch (err: any) {
    log.error('admin.reimport_indices_failed', { grades, error: err })
    return c.json({ ok: false, error: String(err?.message ?? err) }, 500)
  }
})
