import { Hono } from 'hono'
import { db } from '../db/client'
import { authMiddleware, requireRole } from '../middleware/auth'
import { hashPassword } from '../utils/crypto'
import { newId, newInviteCode } from '../utils/id'

export const adminRoutes = new Hono()
adminRoutes.use('*', authMiddleware)
adminRoutes.use('*', requireRole('admin'))

// Users
adminRoutes.get('/users', async (c) => {
  const user = c.get('user')
  const role = c.req.query('role')
  let q = 'SELECT id, email, nombre, apellido, role, grade, group_name, is_active, created_at, last_login FROM users WHERE school_id = ?'
  const params: any[] = [user.schoolId]
  if (role) { q += ' AND role = ?'; params.push(role) }
  q += ' ORDER BY role, apellido, nombre'
  return c.json(db.query(q).all(...params))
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

  const email = String(body.email).toLowerCase().trim()
  if (db.query('SELECT id FROM users WHERE email = ?').get(email)) {
    return c.json({ error: 'El email ya está registrado' }, 409)
  }

  const id = newId()
  const hash = await hashPassword(String(body.password))
  db.run(`
    INSERT INTO users (id, email, password_hash, nombre, apellido, role, grade, group_name, school_id, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `, [id, email, hash, String(body.nombre).trim(), String(body.apellido).trim(),
      body.role, body.grade ? Number(body.grade) : null,
      body.group_name ? String(body.group_name).trim() : null,
      user.schoolId, user.sub])

  return c.json({ id }, 201)
})

adminRoutes.patch('/users/:id', async (c) => {
  const user = c.get('user')
  const { id } = c.req.param()
  const body = await c.req.json().catch(() => null)
  if (!body) return c.json({ error: 'Datos requeridos' }, 400)

  const target = db.query('SELECT id FROM users WHERE id = ? AND school_id = ?').get(id, user.schoolId)
  if (!target) return c.json({ error: 'Usuario no encontrado' }, 404)

  if (body.is_active !== undefined) {
    db.run('UPDATE users SET is_active = ? WHERE id = ?', [body.is_active ? 1 : 0, id])
  }
  if (body.password) {
    if (String(body.password).length < 8) return c.json({ error: 'Contraseña muy corta' }, 400)
    const hash = await hashPassword(String(body.password))
    db.run('UPDATE users SET password_hash = ? WHERE id = ?', [hash, id])
  }
  return c.json({ ok: true })
})

// Invite codes
adminRoutes.get('/invite-codes', async (c) => {
  const user = c.get('user')
  const rows = db.query(`
    SELECT ic.*, u.nombre || ' ' || u.apellido as created_by_name
    FROM invite_codes ic LEFT JOIN users u ON ic.created_by = u.id
    WHERE ic.school_id = ?
    ORDER BY ic.created_at DESC LIMIT 100
  `).all(user.schoolId) as any[]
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
    db.run(`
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

  const totals = db.query(`
    SELECT
      (SELECT COUNT(*) FROM users WHERE school_id = ? AND role = 'estudiante' AND is_active = 1) as total_students,
      (SELECT COUNT(*) FROM users WHERE school_id = ? AND role = 'docente' AND is_active = 1) as total_teachers,
      (SELECT COUNT(*) FROM prompt_logs WHERE school_id = ? AND created_at >= ?) as total_prompts,
      (SELECT COUNT(DISTINCT user_id) FROM prompt_logs WHERE school_id = ? AND created_at >= ?) as active_users
  `).get(user.schoolId, user.schoolId, user.schoolId, since, user.schoolId, since) as any

  const byGrade = db.query(`
    SELECT u.grade, COUNT(p.id) as prompts, COUNT(DISTINCT p.user_id) as active_students
    FROM prompt_logs p JOIN users u ON p.user_id = u.id
    WHERE p.school_id = ? AND p.created_at >= ?
    GROUP BY u.grade ORDER BY u.grade
  `).all(user.schoolId, since) as any[]

  const byAgent = db.query(`
    SELECT agent, COUNT(*) as count
    FROM prompt_logs WHERE school_id = ? AND created_at >= ?
    GROUP BY agent ORDER BY count DESC
  `).all(user.schoolId, since) as any[]

  const topGroups = db.query(`
    SELECT u.grade, u.group_name, COUNT(p.id) as prompts,
           COUNT(DISTINCT p.user_id) as active_students
    FROM prompt_logs p JOIN users u ON p.user_id = u.id
    WHERE p.school_id = ? AND p.created_at >= ?
    GROUP BY u.grade, u.group_name
    ORDER BY prompts DESC LIMIT 10
  `).all(user.schoolId, since) as any[]

  const ragStatus = db.query(`
    SELECT grade, COUNT(*) as chunks, COUNT(DISTINCT subject) as subjects
    FROM pdf_chunks GROUP BY grade ORDER BY grade
  `).all() as any[]

  return c.json({ totals, byGrade, byAgent, topGroups, ragStatus, days })
})

// Per-teacher stats
adminRoutes.get('/teacher-stats', async (c) => {
  const user = c.get('user')
  const since = Math.floor(Date.now() / 1000) - 30 * 86400

  const teachers = db.query(`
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
  `).all(since, since, user.schoolId) as any[]

  return c.json(teachers)
})

// RAG ingest status
adminRoutes.get('/rag-status', async (c) => {
  const rows = db.query(`
    SELECT grade, subject, book_title, COUNT(*) as chunk_count
    FROM pdf_chunks GROUP BY grade, subject, book_title
    ORDER BY grade, subject
  `).all() as any[]
  return c.json(rows)
})

// Rebuild FTS5 index from pdf_chunks content table
adminRoutes.post('/rebuild-fts', async (c) => {
  try {
    db.run("INSERT INTO pdf_chunks_fts(pdf_chunks_fts) VALUES('rebuild')")
    const row = db.query("SELECT COUNT(*) as cnt FROM pdf_chunks_fts").get() as any
    return c.json({ ok: true, ftsRows: row?.cnt ?? 0 })
  } catch (err: any) {
    return c.json({ ok: false, error: String(err?.message ?? err) }, 500)
  }
})
