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
  "docente": [
    "/docente",
    "/docente/tareas",
    "/docente/tareas/nueva",
    "/docente/tareas/:id",
    "/docente/tareas/:id/lote",
    "/docente/clases",
    "/docente/clases/:id",
    "/docente/clases/:id/sesion",
    "/docente/alumnos/:id",
    "/docente/quizzes",
    "/docente/quizzes/nuevo",
    "/docente/quizzes/:id",
    "/docente/conceptos",
    "/docente/materiales",
    "/docente/presentaciones",
    "/docente/presentaciones/:id",
    "/docente/notas",
    "/docente/monitor",
    "/docente/tendencias",
    "/docente/preguntas",
    "/docente/limites",
    "/docente/lecciones",
    "/docente/lecciones/:id",
    "/docente/exportar"
  ],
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
