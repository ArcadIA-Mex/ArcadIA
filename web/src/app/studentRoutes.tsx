import type { ComponentType } from 'react';
import { lazy } from 'react';
import type { RouteObject } from 'react-router';
import { Navigate, useParams } from 'react-router';
import type { FeatureKey } from '@/api/proposed';
import { FeatureGate } from '@/flags';

function page<M>(path: string, load: () => Promise<M>, name: keyof M): RouteObject {
  return { path, lazy: async () => ({ Component: (await load())[name] as ComponentType }) };
}

function gatedPage<M>(feature: FeatureKey, path: string, load: () => Promise<M>, name: keyof M): RouteObject {
  const Page = lazy(async () => ({ default: (await load())[name] as ComponentType }));
  return { path, element: <FeatureGate feature={feature}><Page /></FeatureGate> };
}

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
  page('/estudiante/agentes', () => import('@/features/agents/AgentsPage'), 'AgentsPage'),
  gatedPage('agent_evalua', '/estudiante/agentes/evalua', () => import('@/features/agents/EvaluaPlaceholder'), 'EvaluaPlaceholder'),
  page('/estudiante/agentes/:agent', () => import('@/features/agents/AgentPage'), 'AgentPage'),
  page('/estudiante/perfil', () => import('@/features/profile/StudentProfilePage'), 'StudentProfilePage'),
];
