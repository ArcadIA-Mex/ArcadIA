import { atomicRoute } from '../db/atomicRoute'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { db, isPostgres } from '../db/runtime'
import { DUMMY_PASSWORD_HASH, hashPassword, verifyPassword } from '../utils/crypto'
import { signAccessToken } from '../utils/jwt'
import { newId } from '../utils/id'
import { authMiddleware } from '../middleware/auth'
import { loginRateLimit, oauthRateLimit, passwordRateLimit, registerRateLimit } from '../middleware/rateLimit'
import { env } from '../utils/env'
import { log, type LogFields } from '../utils/logger'
import { createHmac, randomUUID } from 'node:crypto'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'

export const authRoutes = new Hono()

/**
 * Sign-in bodies are a few fields. Capped before the rate limiter reads the email,
 * and before a password is encoded for bcrypt, so a huge body costs nothing.
 */
const authBodyLimit = bodyLimit({ maxSize: 8 * 1024, onError: (c) => c.json({ error: 'Solicitud demasiado grande' }, 413) })
/** One answer for a bad invite code and a taken email, so registering can't be used to test which emails have accounts. */
const REGISTER_REFUSED = 'No se pudo completar el registro. Revisa tu código de acceso.'

function oauthSecret() { return env('JWT_SECRET') ?? 'arcadia-development-oauth-secret' }
function signGoogleState(value: string) { return createHmac('sha256', oauthSecret()).update(value).digest('base64url') }
function makeGoogleState(returnTo: string, nonce: string) {
  const payload = Buffer.from(JSON.stringify({ returnTo, nonce, exp: Date.now() + 10 * 60 * 1000 })).toString('base64url')
  return `${payload}.${signGoogleState(payload)}`
}
function readGoogleState(state: string | null) {
  if (!state) return null
  const [payload, signature] = state.split('.')
  if (!payload || !signature || signGoogleState(payload) !== signature) return null
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { returnTo?: string; nonce?: string; exp?: number }
    if (!parsed.exp || parsed.exp < Date.now()) return null
    const returnTo = typeof parsed.returnTo === 'string' && /^https?:\/\//.test(parsed.returnTo) ? parsed.returnTo : null
    return returnTo && typeof parsed.nonce === 'string' && parsed.nonce.length > 20 ? { returnTo, nonce: parsed.nonce } : null
  } catch { return null }
}
/**
 * How loud each Google sign-in failure is. Configuration and provider problems
 * block everyone (error); the rest are one user's account or browser (warn);
 * pressing "cancel" at Google is normal (info).
 */
const OAUTH_FAILURE_LEVEL: Record<string, 'info' | 'warn' | 'error'> = {
  oauth_denied: 'info',
  oauth_unavailable: 'error',
  oauth_exchange_failed: 'error',
  oauth_profile_failed: 'error',
  oauth_failed: 'error',
}

function googleConfigured() { return !!(env('GOOGLE_CLIENT_ID') && env('GOOGLE_CLIENT_SECRET') && env('GOOGLE_REDIRECT_URI') && env('GOOGLE_FRONTEND_ORIGIN')) }
function trustedGoogleEmail(email: string, hostedDomain: unknown) {
  const domain = email.toLowerCase().split('@')[1]
  if (domain === 'gmail.com' || domain === 'googlemail.com') return true
  return typeof hostedDomain === 'string' && hostedDomain.trim().length > 0
}

authRoutes.get('/google/start', oauthRateLimit(), async (c) => {
  const jsonResponse = c.req.query('response') === 'json'
  if (!googleConfigured()) return c.json({ error: 'Google OAuth no está configurado.' }, 503)
  const configuredOrigin = env('GOOGLE_FRONTEND_ORIGIN')!.replace(/\/+$/, '')
  const requestedReturnTo = c.req.query('returnTo')
  const returnTo = requestedReturnTo?.startsWith(`${configuredOrigin}/`) ? requestedReturnTo : `${configuredOrigin}/ingresar/google`
  const nonce = randomUUID()
  await db.run(`DELETE FROM google_oauth_transactions WHERE expires_at < ${db.now}`)
  await db.run('INSERT INTO google_oauth_transactions (nonce, return_to, expires_at) VALUES (?, ?, ?)', [nonce, returnTo, Math.floor(Date.now() / 1000) + 600])
  setCookie(c, 'arcadia_google_oauth', nonce, { httpOnly: true, sameSite: 'Lax', secure: c.req.url.startsWith('https://'), maxAge: 600, path: '/api/auth/google' })
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  url.search = new URLSearchParams({
    client_id: env('GOOGLE_CLIENT_ID')!, redirect_uri: env('GOOGLE_REDIRECT_URI')!, response_type: 'code',
    scope: 'openid email profile', access_type: 'online', state: makeGoogleState(returnTo, nonce), prompt: 'select_account',
  }).toString()
  if (jsonResponse) return c.json({ url: url.toString() })
  return c.redirect(url.toString(), 302)
})

authRoutes.get('/google/callback', async (c) => {
  const state = readGoogleState(c.req.query('state') ?? null)
  const returnTo = state?.returnTo ?? `${env('GOOGLE_FRONTEND_ORIGIN') ?? ''}/ingresar`
  const fail = (code: string, fields: LogFields = {}, level = OAUTH_FAILURE_LEVEL[code] ?? 'warn') => {
    // The callback always answers with a redirect, so the access line shows a
    // 302 either way; this line is the only record of why sign-in failed.
    log[level]('auth.oauth_failed', { code, ...fields })
    deleteCookie(c, 'arcadia_google_oauth', { path: '/api/auth/google' }); return c.redirect(`${returnTo}${returnTo.includes('?') ? '&' : '?'}oauth_error=${encodeURIComponent(code)}`, 302)
  }
  if (!googleConfigured()) return fail('oauth_unavailable')
  // Same code for the browser as before; logged apart because an expired or
  // tampered state is one user's problem, not a broken deployment.
  if (!state) return fail('oauth_unavailable', { reason: 'invalid_state' }, 'warn')
  const browserNonce = getCookie(c, 'arcadia_google_oauth')
  if (!browserNonce || browserNonce !== state.nonce) return fail('oauth_state_mismatch')
  const transaction = await db.query(`
    UPDATE google_oauth_transactions
    SET consumed_at = ${db.now}
    WHERE nonce = ?
      AND return_to = ?
      AND expires_at > ${db.now}
      AND consumed_at IS NULL
    RETURNING nonce
  `).get(state.nonce, state.returnTo)
  if (!transaction) return fail('oauth_state_replayed')
  const code = c.req.query('code')
  if (!code) return fail('oauth_denied')
  try {
    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code, client_id: env('GOOGLE_CLIENT_ID')!, client_secret: env('GOOGLE_CLIENT_SECRET')!, redirect_uri: env('GOOGLE_REDIRECT_URI')!, grant_type: 'authorization_code' }),
    })
    if (!tokenResponse.ok) return fail('oauth_exchange_failed', { status: tokenResponse.status })
    const tokenBody = await tokenResponse.json() as { access_token?: string }
    if (!tokenBody.access_token) return fail('oauth_exchange_failed')
    const profileResponse = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: `Bearer ${tokenBody.access_token}` } })
    if (!profileResponse.ok) return fail('oauth_profile_failed', { status: profileResponse.status })
    const profile = await profileResponse.json() as { sub?: string; email?: string; email_verified?: boolean; hd?: string }
    if (!profile.sub || !profile.email || profile.email_verified !== true) return fail('oauth_email_unverified')
    const user = await db.query(`SELECT u.*, s.name as school_name FROM users u JOIN schools s ON u.school_id = s.id WHERE lower(u.email) = lower(?) AND u.is_active = 1`).get(profile.email) as any
    if (!user) return fail('oauth_account_not_found')
    if (user.google_subject && user.google_subject !== profile.sub) return fail('oauth_identity_mismatch', { userId: user.id })
    if (!user.google_subject && !trustedGoogleEmail(profile.email, profile.hd)) return fail('oauth_link_requires_password', { userId: user.id })
    const linked = await db.query('SELECT id FROM users WHERE google_subject = ? AND id <> ?').get(profile.sub, user.id) as any
    if (linked) return fail('oauth_account_linked', { userId: user.id })
    const claimedUser = await db.query(`
      UPDATE users
      SET google_subject = ?, last_login = ${db.now}
      WHERE id = ? AND is_active = 1 AND (google_subject IS NULL OR google_subject = ?)
      RETURNING id, google_subject, password_hash, role, school_id, grade, group_name
    `).get(profile.sub, user.id, profile.sub) as any
    if (!claimedUser || claimedUser.google_subject !== profile.sub) return fail('oauth_identity_mismatch')
    const accessToken = await signAccessToken({ sub: claimedUser.id, role: claimedUser.role, schoolId: claimedUser.school_id, grade: claimedUser.grade ?? undefined, groupName: claimedUser.group_name ?? undefined }, claimedUser.password_hash)
    return c.redirect(`${returnTo}#token=${encodeURIComponent(accessToken)}`, 302)
  } catch (error) {
    return fail('oauth_failed', { error })
  }
})

authRoutes.post('/login', authBodyLimit, loginRateLimit(), async (c) => {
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

  // One path for every refusal: with no active account the password is checked
  // against a throwaway hash, so the bcrypt work and the response time match a wrong
  // password and don't reveal which emails have accounts. A refusal added to the
  // query above (a disabled school, a hidden account) gets the same treatment.
  const valid = await verifyPassword(String(body.password), user?.password_hash ?? DUMMY_PASSWORD_HASH)
  if (!user || !valid) {
    // The access line already records the 401 at warn; this adds why, and whose
    // account, so repeated attempts against one user stand out. Never the email.
    log.info('auth.login_failed', user ? { reason: 'wrong_password', userId: user.id } : { reason: 'unknown_account' })
    return c.json({ error: 'Credenciales incorrectas' }, 401)
  }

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

authRoutes.post('/register', authBodyLimit, registerRateLimit(), async (c) => {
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

    if (!invite) {
      log.info('auth.register_failed', { reason: 'invalid_invite' })
      return c.json({ error: REGISTER_REFUSED }, 400)
    }

    const email = String(body.email).toLowerCase().trim()
    const existing = (await db.query('SELECT id FROM users WHERE email = ?').get(email))
    if (existing) {
      // Same answer as a bad code: the log keeps the real reason.
      log.info('auth.register_failed', { reason: 'email_taken', schoolId: invite.school_id })
      return c.json({ error: REGISTER_REFUSED }, 400)
    }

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

authRoutes.post('/change-password', authMiddleware, authBodyLimit, passwordRateLimit(), async (c) => {
  const body = await c.req.json().catch(() => null)
  if (!body?.currentPassword || !body?.newPassword) {
    return c.json({ error: 'Contraseñas requeridas' }, 400)
  }
  if (String(body.newPassword).length < 8) {
    return c.json({ error: 'La nueva contraseña debe tener al menos 8 caracteres' }, 400)
  }

  const payload = c.get('user')
  // A row deactivated or removed after the auth check is refused like a wrong
  // password (same bcrypt work) instead of crashing on a missing hash.
  const user = (await db.query('SELECT password_hash FROM users WHERE id = ? AND is_active = 1').get(payload.sub)) as any
  const valid = await verifyPassword(String(body.currentPassword), user?.password_hash ?? DUMMY_PASSWORD_HASH)
  if (!user || !valid) {
    log.info('auth.password_change_failed', { reason: user ? 'wrong_current_password' : 'unknown_account', userId: payload.sub })
    return c.json({ error: 'Contraseña actual incorrecta' }, 401)
  }

  const hash = await hashPassword(String(body.newPassword))
  await db.run('UPDATE users SET password_hash = ? WHERE id = ?', [hash, payload.sub])
  return c.json({ ok: true })
})
