import type { ComponentType } from 'react';
import { lazy } from 'react';
import type { RouteObject } from 'react-router';
import type { FeatureKey } from '@/api/proposed';
import { FeatureGate } from '@/flags';
import { MVP_MODE } from '@/lib/env';

function page<M>(path: string, load: () => Promise<M>, name: keyof M): RouteObject {
  return { path, lazy: async () => ({ Component: (await load())[name] as ComponentType }) };
}

function gatedPage<M>(feature: FeatureKey, path: string, load: () => Promise<M>, name: keyof M): RouteObject {
  const Page = lazy(async () => ({ default: (await load())[name] as ComponentType }));
  return { path, element: <FeatureGate feature={feature}><Page /></FeatureGate> };
}

// Live builds use the endpoints the backend has today; mock/demo builds keep web/'s fuller prototypes (same split as web/).
const classes = async () => ({ ClassesPage: MVP_MODE ? (await import('@/features/mvp/ClassesPage')).ClassesPage : (await import('@/features/admin/ClassesPage')).ClassesPage });
const classDetail = async () => ({ ClassDetailPage: MVP_MODE ? (await import('@/features/mvp/ClassesPage')).ClassDetailPage : (await import('@/features/admin/ClassDetailPage')).ClassDetailPage });
const deferred = () => import('@/features/mvp/DeferredPage');
const limits = async () => ({ LimitsPage: MVP_MODE ? (await import('@/features/insights/AdminLimitsPage')).AdminLimitsPage : (await import('@/features/admin/CapsPage')).CapsPage });

/** Admin pages inside AdminWorkspace (the home dashboard has its own layout in App.tsx). */
export const adminRoutes: RouteObject[] = [
  page('/admin/usuarios', () => import('@/features/admin/UsersPage'), 'UsersPage'),
  page('/admin/consentimiento', () => import('@/features/admin/ConsentFormPage'), 'ConsentFormPage'),
  page('/admin/clases', classes, 'ClassesPage'),
  page('/admin/clases/:id', classDetail, 'ClassDetailPage'),
  page('/admin/limites', limits, 'LimitsPage'),
  page('/admin/analitica', () => import('@/features/admin/AnalyticsPage'), 'AnalyticsPage'),
  gatedPage('learning_insights', '/admin/aprendizaje', () => import('@/features/admin/InsightsPage'), 'InsightsPage'),
  // Textbook requests are a proposed API (/textbook-requests) the backend does not have yet.
  ...(MVP_MODE
    ? [page('/admin/libros', deferred, 'DeferredPage'), page('/admin/libros/revision', deferred, 'DeferredPage')]
    : [
        page('/admin/libros', () => import('@/features/textbooks/TextbooksPage'), 'TextbooksPage'),
        page('/admin/libros/revision', () => import('@/features/textbooks/StaffReviewPage'), 'StaffReviewPage'),
      ]),
];
