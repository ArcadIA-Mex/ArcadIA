import { atomicRoute } from '../db/atomicRoute'
import { Hono } from 'hono'
import { db, isPostgres } from '../db/runtime'
import { hashPassword, verifyPassword } from '../utils/crypto'
import { signAccessToken, verifyToken } from '../utils/jwt'
import { newId } from '../utils/id'
import { authMiddleware } from '../middleware/auth'
import { loginRateLimit } from '../middleware/rateLimit'

export const authRoutes = new Hono()

authRoutes.post('/login', loginRateLimit(), async (c) => {
  const body = await c.req.json().catch(() => null)
  if (!body?.email || !body?.password) {
    return c.json({ error: 'Email y contraseña requeridos' }, 400)
  }

  const email = String(body.email).toLowerCase().trim()
  const user = (await db.query(`
    SELECT u.*, s.code as school_code, s.name as school_name
    FROM users u JOIN schools s ON u.school_id = s.id
    WHERE u.email = ? AND u.is_active = 1
  `).get(email)) as any

  if (!user) return c.json({ error: 'Credenciales incorrectas' }, 401)

  const valid = await verifyPassword(String(body.password), user.password_hash)
  if (!valid) return c.json({ error: 'Credenciales incorrectas' }, 401)

  await db.run(`UPDATE users SET last_login = ${db.now} WHERE id = ?`, [user.id])

  const token = await signAccessToken({
    sub: user.id,
    role: user.role,
    schoolId: user.school_id,
    grade: user.grade ?? undefined,
    groupName: user.group_name ?? undefined,
  }, user.password_hash)

  return c.json({
    token,
    user: {
      id: user.id,
      email: user.email,
      nombre: user.nombre,
      apellido: user.apellido,
      role: user.role,
      grade: user.grade,
      groupName: user.group_name,
      schoolId: user.school_id,
      schoolName: user.school_name,
      schoolType: user.school_type ?? (user.grade >= 10 ? 'preparatoria' : 'secundaria'),
    },
  })
})

authRoutes.post('/register', loginRateLimit(), async (c) => {
  const body = await c.req.json().catch(() => null)
  if (!body?.code || !body?.email || !body?.password || !body?.nombre || !body?.apellido) {
    return c.json({ error: 'Todos los campos son requeridos' }, 400)
  }

  if (String(body.password).length < 8) {
    return c.json({ error: 'La contraseña debe tener al menos 8 caracteres' }, 400)
  }
  // Bcrypt runs before the database lock; invite consumption remains atomic.
  const hash = await hashPassword(String(body.password))
  return atomicRoute(async () => {
    const code = String(body.code).toUpperCase().trim()
    const invite = (await db.query(`
      SELECT * FROM invite_codes
      WHERE code = ? AND used_by IS NULL AND expires_at > ${db.now}${isPostgres ? ' FOR UPDATE' : ''}
    `).get(code)) as any

    if (!invite) return c.json({ error: 'Código inválido o expirado' }, 400)

    const email = String(body.email).toLowerCase().trim()
    const existing = (await db.query('SELECT id FROM users WHERE email = ?').get(email))
    if (existing) return c.json({ error: 'Este email ya está registrado' }, 409)

    const id = newId()

    await db.run(`
      INSERT INTO users (id, email, password_hash, nombre, apellido, role, grade, group_name, school_id, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [id, email, hash, String(body.nombre).trim(), String(body.apellido).trim(),
        invite.role, invite.grade, invite.group_name, invite.school_id, invite.created_by])

    await db.run(`UPDATE invite_codes SET used_by = ?, used_at = ${db.now} WHERE code = ?`, [id, code])

    const token = await signAccessToken({
      sub: id,
      role: invite.role,
      schoolId: invite.school_id,
      grade: invite.grade ?? undefined,
      groupName: invite.group_name ?? undefined,
    })

    const school = (await db.query('SELECT name FROM schools WHERE id = ?').get(invite.school_id)) as any

    return c.json({
      token,
      user: {
        id,
        email,
        nombre: String(body.nombre).trim(),
        apellido: String(body.apellido).trim(),
        role: invite.role,
        grade: invite.grade,
        groupName: invite.group_name,
        schoolId: invite.school_id,
        schoolName: school?.name,
        schoolType: invite.grade >= 10 ? 'preparatoria' : 'secundaria',
      },
    }, 201)
  })(c)
})

authRoutes.get('/me', authMiddleware, async (c) => {
  const payload = c.get('user')
  const user = (await db.query(`
    SELECT u.id, u.email, u.nombre, u.apellido, u.role, u.grade, u.group_name, u.school_id,
           s.name as school_name
    FROM users u JOIN schools s ON u.school_id = s.id
    WHERE u.id = ? AND u.is_active = 1
  `).get(payload.sub)) as any

  if (!user) return c.json({ error: 'Usuario no encontrado' }, 404)

  return c.json({
    id: user.id,
    email: user.email,
    nombre: user.nombre,
    apellido: user.apellido,
    role: user.role,
    grade: user.grade,
    groupName: user.group_name,
    schoolId: user.school_id,
    schoolName: user.school_name,
    schoolType: user.school_type ?? (user.grade >= 10 ? 'preparatoria' : 'secundaria'),
  })
})

authRoutes.post('/logout', authMiddleware, async (c) => {
  await db.run('DELETE FROM sessions WHERE id = ? AND user_id = ?', [c.get('user').jti, c.get('user').sub])
  return c.json({ ok: true })
})

authRoutes.post('/change-password', authMiddleware, async (c) => {
  const body = await c.req.json().catch(() => null)
  if (!body?.currentPassword || !body?.newPassword) {
    return c.json({ error: 'Contraseñas requeridas' }, 400)
  }
  if (String(body.newPassword).length < 8) {
    return c.json({ error: 'La nueva contraseña debe tener al menos 8 caracteres' }, 400)
  }

  const payload = c.get('user')
  const user = (await db.query('SELECT password_hash FROM users WHERE id = ?').get(payload.sub)) as any
  const valid = await verifyPassword(String(body.currentPassword), user.password_hash)
  if (!valid) return c.json({ error: 'Contraseña actual incorrecta' }, 401)

  const hash = await hashPassword(String(body.newPassword))
  await db.run('UPDATE users SET password_hash = ? WHERE id = ?', [hash, payload.sub])
  return c.json({ ok: true })
})
