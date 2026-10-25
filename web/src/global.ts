/**
 * Public constants for the browser application. Everything here may be shipped
 * to users. No credentials, private configuration, or environment reads.
 * Visual values live in styles/tokens.css; translated copy stays in i18n.
 */
export const APP_NAME = 'ArcadIA';

export const SUPPORTED_LOCALES = ['es', 'en'] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'es';

/** Existing role identifiers, not an authorization policy. */
export const ROLES = ['estudiante', 'docente', 'admin'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_HOME = {
  estudiante: '/estudiante',
  docente: '/docente',
  admin: '/admin',
} as const satisfies Record<Role, string>;

/** Existing public URL contracts; exporting a path does not register a route. */
export const PUBLIC_ROUTES = {
  home: '/',
  secundaria: '/secundaria',
  preparatoria: '/preparatoria',
  pricing: '/precios',
  contact: '/contacto',
  privacy: '/privacidad',
  terms: '/terminos',
  login: '/ingresar',
  register: '/registro',
} as const;
