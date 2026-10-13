import type { ApiUser } from '@/api';

export type Role = ApiUser['role'];

export const ROLES: readonly Role[] = ['estudiante', 'docente', 'admin'];

/** Each role's area is its URL prefix. */
export function roleHome(role: Role): string {
  return `/${role}`;
}

/** Only allow in-app redirects after login (no open redirects). */
export function safeNext(next: string | null, role: Role): string {
  if (next && next.startsWith(`/${role}`) && !next.startsWith('//')) return next;
  return roleHome(role);
}
