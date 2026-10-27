import { sign, verify } from 'hono/jwt'
import { env } from './env'
import { db } from '../db/runtime'

const DEVELOPMENT_SECRET = 'arcadia-dev-secret-change-in-production-now'
export function signingSecret(value = env('JWT_SECRET'), mode = env('NODE_ENV')): Uint8Array {
  if (mode === 'development' && !value) return new TextEncoder().encode(DEVELOPMENT_SECRET)
  if (!value || value === DEVELOPMENT_SECRET || new TextEncoder().encode(value).length < 32) {
    throw new Error('JWT_SECRET must be a private signing secret of at least 32 bytes.')
  }
  return new TextEncoder().encode(value)
}
// HS256 key from the same secret bytes as before, so tokens issued before a deploy still verify.
const secret = await crypto.subtle.importKey('raw', signingSecret() as Uint8Array<ArrayBuffer>, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
const TOKEN_LIFETIME_S = 24 * 60 * 60

export interface JWTPayload {
  sub: string
  role: 'estudiante' | 'docente' | 'admin'
  schoolId: string
  grade?: number
  groupName?: string
  jti?: string
}

export async function credentialHash(passwordHash: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(passwordHash))
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('')
}

export async function signAccessToken(payload: JWTPayload, expectedPasswordHash?: string): Promise<string> {
  const user = await db.query('SELECT password_hash FROM users WHERE id = ? AND is_active = 1').get(payload.sub) as { password_hash: string } | null
  if (!user) throw new Error('Cannot create a session for an inactive or missing user.')
  if (expectedPasswordHash && user.password_hash !== expectedPasswordHash) throw new Error('Credentials changed during sign-in.')
  const id = crypto.randomUUID()
  const issuedAt = Math.floor(Date.now() / 1000)
  const expiresAt = issuedAt + TOKEN_LIFETIME_S
  await db.run(`DELETE FROM sessions WHERE expires_at <= ${db.now}`)
  await db.run('INSERT INTO sessions (id, user_id, refresh_token_hash, expires_at) VALUES (?, ?, ?, ?)',
    [id, payload.sub, await credentialHash(user.password_hash), expiresAt])
  return sign({ ...payload, type: 'access', jti: id, iat: issuedAt, exp: expiresAt }, secret, 'HS256')
}

export async function verifyToken(token: string): Promise<JWTPayload | null> {
  try {
    const payload = await verify(token, secret, 'HS256')
    if (payload.type !== 'access' || typeof payload.sub !== 'string' || !payload.sub ||
        typeof payload.jti !== 'string' || !payload.jti || typeof payload.exp !== 'number') return null
    return payload as unknown as JWTPayload
  } catch {
    return null
  }
}
