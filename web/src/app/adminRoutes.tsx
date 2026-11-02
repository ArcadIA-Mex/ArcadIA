import type { RouteObject } from 'react-router';
import { lazyPage as page } from './lazyPage';

/** Admin pages inside AdminWorkspace (the home dashboard has its own layout in App.tsx). */
export const adminRoutes: RouteObject[] = [
  page('/admin/uso-docente', () => import('@/features/admin/FeatureUsagePage'), 'FeatureUsagePage'),
  page('/admin/usuarios', () => import('@/features/admin/UsersPage'), 'UsersPage'),
  page('/admin/clases', () => import('@/features/admin/ClassesPage'), 'ClassesPage'),
  page('/admin/clases/:id', () => import('@/features/admin/ClassesPage'), 'ClassDetailPage'),
  page('/admin/limites', () => import('@/features/insights/AdminLimitsPage'), 'AdminLimitsPage'),
  page('/admin/analitica', () => import('@/features/admin/AnalyticsPage'), 'AnalyticsPage'),
];
