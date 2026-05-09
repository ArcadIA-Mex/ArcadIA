import type { Context, Next } from 'hono'
import { verifyToken } from '../utils/jwt'

export async function authMiddleware(c: Context, next: Next) {
  const header = c.req.header('Authorization')
  if (!header?.startsWith('Bearer ')) {
    return c.json({ error: 'No autorizado' }, 401)
  }
  const token = header.slice(7)
  const payload = await verifyToken(token)
  if (!payload) {
    return c.json({ error: 'Token inválido o expirado' }, 401)
  }
  c.set('user', payload)
  await next()
}

export function requireRole(...roles: string[]) {
  return async (c: Context, next: Next) => {
    const user = c.get('user')
    if (!user || !roles.includes(user.role)) {
      return c.json({ error: 'Acceso denegado' }, 403)
    }
    await next()
  }
}
