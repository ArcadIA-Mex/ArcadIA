import type { MiddlewareHandler } from 'hono'
import { credentialHash, verifyToken, type JWTPayload } from '../utils/jwt'
import { db } from '../db/runtime'

export type AppEnv = { Variables: { user: JWTPayload; requestId: string } }

export const authMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  const header = c.req.header('Authorization')
  if (!header?.startsWith('Bearer ')) {
    return c.json({ error: 'No autorizado' }, 401)
  }
  const token = header.slice(7)
  const payload = await verifyToken(token)
  if (!payload) {
    return c.json({ error: 'Token inválido o expirado' }, 401)
  }
  const user = await db.query(`SELECT u.id, u.role, u.school_id, u.grade, u.group_name,
      u.password_hash, s.refresh_token_hash
    FROM users u JOIN sessions s ON s.user_id = u.id
    WHERE u.id = ? AND u.is_active = 1 AND s.id = ? AND s.expires_at > ${db.now}`)
    .get(payload.sub, payload.jti) as any
  if (!user || user.refresh_token_hash !== await credentialHash(user.password_hash)) {
    return c.json({ error: 'Sesión inválida o revocada' }, 401)
  }
  c.set('user', {
    sub: user.id, role: user.role, schoolId: user.school_id,
    grade: user.grade ?? undefined, groupName: user.group_name ?? undefined, jti: payload.jti,
  })
  await next()
}

export function requireRole(...roles: string[]): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const user = c.get('user')
    if (!user || !roles.includes(user.role)) {
      return c.json({ error: 'Acceso denegado' }, 403)
    }
    await next()
  }
}
