import type { RouteObject } from 'react-router';
import { Navigate, useParams } from 'react-router';
import { lazyPage as page } from './lazyPage';

/** web/'s subject URL; subjects now live at /estudiante/materias/:subject. */
function SubjectRedirect() {
  const { subject = '' } = useParams();
  return <Navigate to={`/estudiante/materias/${encodeURIComponent(subject)}`} replace />;
}

/** Student pages ported from web/, inside the student workspace (the Figma dashboards are in App.tsx). */
export const studentRoutes: RouteObject[] = [
  // web/'s "Mis materias" list is Sean's /estudiante/notas.
  { path: '/estudiante/explorar', element: <Navigate to="/estudiante/notas" replace /> },
  { path: '/estudiante/explorar/materia/:subject', element: <SubjectRedirect /> },
  page('/estudiante/explorar/libro/:book', () => import('@/features/explore/BookPage'), 'BookPage'),
  page('/estudiante/explorar/libro/:book/unidad/:unitId', () => import('@/features/explore/UnitPage'), 'UnitPage'),
  page('/estudiante/perfil', () => import('@/features/profile/StudentProfilePage'), 'StudentProfilePage'),
];
