/**
 * Public constants for the browser application. Everything here may be shipped
 * to users. No credentials, private configuration, or environment reads.
 * Visual values live in styles/tokens.css; translated copy stays in i18n.
 */
export const APP_NAME = 'ArcadIA';

export type Locale = 'es' | 'en';

/** Existing role identifiers, not an authorization policy. */
export const ROLES = ['estudiante', 'docente', 'admin'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_HOME = {
  estudiante: '/estudiante',
  docente: '/docente',
  admin: '/admin',
} as const satisfies Record<Role, string>;
