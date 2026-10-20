import type { Role } from '@/global';
/** Existing URLs reserved for subsequent migration steps; no feature is enabled here. */
export const pendingRoutes: Record<Role, readonly string[]> = {
  "estudiante": [
    "/estudiante",
    "/estudiante/agentes",
    "/estudiante/agentes/evalua",
    "/estudiante/agentes/:agent",
    "/estudiante/explorar",
    "/estudiante/explorar/libro/:book",
    "/estudiante/explorar/libro/:book/unidad/:unitId",
    "/estudiante/trabajo",
    "/estudiante/trabajo/tarea/:id",
    "/estudiante/trabajo/quiz/:id",
    "/estudiante/perfil"
  ],
  "docente": [],
  "admin": [
    "/admin",
    "/admin/usuarios",
    "/admin/consentimiento",
    "/admin/clases",
    "/admin/clases/:id",
    "/admin/limites",
    "/admin/analitica",
    "/admin/aprendizaje",
    "/admin/libros",
    "/admin/libros/revision"
  ]
};
