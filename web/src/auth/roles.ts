import { ROLE_HOME } from '@/global';
import type { Role } from '@/global';
export type { Role } from '@/global';
export { ROLES } from '@/global';
export const roleHome = (role: Role): string => ROLE_HOME[role];
/** Normalize before checking boundaries so dot segments cannot escape the role. */
export function safeNext(next: string | null, role: Role): string {
  const home = roleHome(role);
  // Control characters and spaces in a redirect are rejected on purpose.
  // eslint-disable-next-line no-control-regex
  if (!next || !next.startsWith('/') || next.startsWith('//') || /[\\\u0000-\u0020]/.test(next)) return home;
  try {
    const url = new URL(next, 'https://arcadia.invalid');
    const path = decodeURIComponent(url.pathname);
    // eslint-disable-next-line no-control-regex
    if (url.origin !== 'https://arcadia.invalid' || /[\\\u0000-\u0020]/.test(path) || path.split('/').some(p => p === '..' || p === '.')) return home;
    return path === home || path.startsWith(`${home}/`) ? url.pathname + url.search + url.hash : home;
  } catch { return home; }
}
