import type { ComponentType } from 'react';
import { createElement, lazy } from 'react';
import type { RouteObject } from 'react-router';
import type { FeatureKey } from '@/api/proposed';
import { FeatureGate } from '@/flags';
import { MVP_MODE } from '@/lib/env';

function page<M>(path: string, load: () => Promise<M>, name: keyof M): RouteObject {
  return { path, lazy: async () => ({ Component: (await load())[name] as ComponentType }) };
}

/** A page behind a school feature flag: 'soon' shows the coming-soon screen, 'off' a 404, and the page chunk only loads when 'on'. */
function gatedPage<M>(feature: FeatureKey, path: string, load: () => Promise<M>, name: keyof M): RouteObject {
  const Page = lazy(async () => ({ default: (await load())[name] as ComponentType }));
  return { path, element: createElement(FeatureGate, { feature, children: createElement(Page) }) };
}

export const teacherRoutes: RouteObject[] = [
  page('/docente/recursos', () => import('@/features/teacher/ResourcesPage'), 'ResourcesPage'),
  page('/docente/ia', () => import('@/features/chat/StudentChatPage'), 'StudentChatPage'),
  page('/docente/actividades/nueva', () => import('@/features/teacher/NewActivityPage'), 'NewActivityPage'),
  page('/docente/calificar', () => import('@/features/teacher/AssessmentsPage'), 'AssessmentsPage'),
  page('/docente/tareas', () => import('@/features/assignments/AssignmentsPage'), 'AssignmentsPage'),
  page('/docente/tareas/nueva', () => import('@/features/assignments/NewAssignmentPage'), 'NewAssignmentPage'),
  page('/docente/tareas/:id', () => import('@/features/mvp/ReviewPage'), 'ReviewPage'),
  // The backend's /bulk-grade sessions are a different contract from this screen's proposed /batch-documents.
  MVP_MODE ? page('/docente/tareas/:id/lote', () => import('@/features/mvp/DeferredPage'), 'DeferredPage') : page('/docente/tareas/:id/lote', () => import('@/features/batch/BatchGradingPage'), 'BatchGradingPage'),
  page('/docente/clases', () => import('@/features/classes/TeacherClassesPage'), 'TeacherClassesPage'),
  page('/docente/clases/:id', () => import('@/features/classes/TeacherClassPage'), 'TeacherClassPage'),
  page('/docente/clases/:id/sesion', () => import('@/features/classes/LiveSessionPage'), 'LiveSessionPage'),
  page('/docente/alumnos/:id', () => import('@/features/classes/StudentDetailPage'), 'StudentDetailPage'),
  page('/docente/quizzes', () => import('@/features/quizzes/QuizzesPage'), 'QuizzesPage'),
  page('/docente/quizzes/nuevo', () => import('@/features/quizzes/NewQuizPage'), 'NewQuizPage'),
  page('/docente/quizzes/:id', () => import('@/features/quizzes/QuizReviewPage'), 'QuizReviewPage'),
  page('/docente/conceptos', () => import('@/features/concepts/ConceptsPage'), 'ConceptsPage'),
  gatedPage('materials', '/docente/materiales', () => import('@/features/materials/MaterialsPage'), 'MaterialsPage'),
  gatedPage('slides', '/docente/presentaciones', () => import('@/features/decks/DecksPage'), 'DecksPage'),
  gatedPage('slides', '/docente/presentaciones/:id', () => import('@/features/decks/DeckEditorPage'), 'DeckEditorPage'),
  page('/docente/notas', () => import('@/features/notes/NotesPage'), 'NotesPage'),
  page('/docente/monitor', () => import('@/features/insights/MonitorPage'), 'MonitorPage'),
  gatedPage('trends', '/docente/tendencias', () => import('@/features/insights/TrendsPage'), 'TrendsPage'),
  gatedPage('topics', '/docente/preguntas', () => import('@/features/insights/TopicsPage'), 'TopicsPage'),
  gatedPage('lessons', '/docente/lecciones', () => import('@/features/lessons/LessonsPage'), 'LessonsPage'),
  gatedPage('lessons', '/docente/lecciones/:id', () => import('@/features/lessons/LessonEditorPage'), 'LessonEditorPage'),
  page('/docente/exportar', () => import('@/features/exporter/ExportPage'), 'ExportPage'),
];
