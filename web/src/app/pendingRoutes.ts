import type { Role } from '@/global';
/** Existing URLs reserved for subsequent migration steps; no feature is enabled here. */
export const pendingRoutes: Record<Role, readonly string[]> = {
  "estudiante": [],
  "docente": [],
  "admin": []
};
