import type { Role } from '@/global';
/** Existing URLs reserved for subsequent migration steps; no feature is enabled here. */
export const pendingRoutes: Record<Role, readonly string[]> = {
  "estudiante": [],
  "docente": [],
  "admin": [
    "/admin",
    "/admin/usuarios",
    "/admin/consentimiento",
    "/admin/clases",
    "/admin/clases/:id",
    "/admin/analitica",
    "/admin/aprendizaje",
    "/admin/libros",
    "/admin/libros/revision"
  ]
};
