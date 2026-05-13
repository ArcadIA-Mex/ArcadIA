import type { MiddlewareHandler } from 'hono'
import { verifyToken, type JWTPayload } from '../utils/jwt'

export type AppEnv = { Variables: { user: JWTPayload } }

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
  c.set('user', payload)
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
