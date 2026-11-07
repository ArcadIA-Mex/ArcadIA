import type { RouteObject } from 'react-router';
import { Navigate, useParams } from 'react-router';
import { lazyPage as page } from './lazyPage';

/** web/'s subject URL; subjects now live at /estudiante/materias/:subject. */
function SubjectRedirect() {
  const { subject = '' } = useParams();
  return <Navigate to={`/estudiante/materias/${encodeURIComponent(subject)}`} replace />;
}

/** Student pages inside the student workspace, each loaded on first visit (the dashboard is in App.tsx). */
export const studentRoutes: RouteObject[] = [
  // One student assistant; old /agentes/:agent links open it with that agent's starter prompt.
  page('/estudiante/agentes', () => import('@/features/assistant/StudentAssistantPage'), 'StudentAssistantPage'),
  page('/estudiante/agentes/:agent', () => import('@/features/assistant/StudentAssistantPage'), 'StudentAssistantPage'),
  page('/estudiante/notas', () => import('@/features/work/StudentNotesPage'), 'StudentNotesPage'),
  page('/estudiante/materias/:subject', () => import('@/features/work/StudentSubjectPage'), 'StudentSubjectPage'),
  page('/estudiante/materias/:subject/seccion/:sectionId', () => import('@/features/work/StudentTextbookPage'), 'StudentTextbookPage'),
  page('/estudiante/trabajo', () => import('@/features/work/StudentWorkPage'), 'StudentWorkPage'),
  page('/estudiante/trabajo/tarea/:id', () => import('@/features/work/StudentAssignmentPage'), 'StudentAssignmentPage'),
  page('/estudiante/trabajo/quiz/:id', () => import('@/features/work/StudentQuizPage'), 'StudentQuizPage'),
  page('/estudiante/estudio', () => import('@/features/study/StudyListPage'), 'StudyListPage'),
  page('/estudiante/estudio/:id', () => import('@/features/study/StudyItemPage'), 'StudyItemPage'),
  // web/'s "Mis materias" list is Sean's /estudiante/notas.
  { path: '/estudiante/explorar', element: <Navigate to="/estudiante/notas" replace /> },
  { path: '/estudiante/explorar/materia/:subject', element: <SubjectRedirect /> },
  page('/estudiante/explorar/libro/:book', () => import('@/features/explore/BookPage'), 'BookPage'),
  page('/estudiante/explorar/libro/:book/unidad/:unitId', () => import('@/features/explore/UnitPage'), 'UnitPage'),
  page('/estudiante/perfil', () => import('@/features/profile/StudentProfilePage'), 'StudentProfilePage'),
];
