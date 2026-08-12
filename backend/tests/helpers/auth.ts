/**
 * Auth helpers.
 *
 * `authMiddleware` verifies the JWT and does no database lookup, so tests can
 * mint tokens directly instead of paying for a login round-trip (which is also
 * rate-limited to 10 per 15 minutes).
 */
import { signAccessToken } from '../../src/utils/jwt'
import { IDS, SCHOOL_ID } from './fixtures'

export async function tokenFor(
  userId: string,
  role: 'estudiante' | 'docente' | 'admin',
  extra: { grade?: number; groupName?: string } = {},
): Promise<string> {
  return signAccessToken({ sub: userId, role, schoolId: SCHOOL_ID, ...extra })
}

export const asTeacher1 = () => tokenFor(IDS.teacher1, 'docente')
export const asTeacher2 = () => tokenFor(IDS.teacher2, 'docente')
export const asStudent1 = () => tokenFor(IDS.student1, 'estudiante', { grade: 7, groupName: 'A' })
export const asStudent2 = () => tokenFor(IDS.student2, 'estudiante', { grade: 7, groupName: 'A' })
export const asStudent3 = () => tokenFor(IDS.student3, 'estudiante', { grade: 8, groupName: 'B' })
export const asAdmin = () => tokenFor('admin-1', 'admin')

/** Request init with bearer auth, JSON body, and a unique IP per call. */
export function authed(
  token: string,
  init: { method?: string; body?: unknown; ip?: string } = {},
): RequestInit {
  return {
    method: init.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      // app.request() sends no IP, so every call would otherwise share the
      // `ip:unknown` bucket and trip the 200/min global limit mid-suite.
      'x-forwarded-for': init.ip ?? `10.0.0.${Math.floor(Math.random() * 250) + 1}`,
    },
    ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
  }
}
