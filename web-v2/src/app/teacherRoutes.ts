import type { ComponentType } from 'react';
import type { RouteObject } from 'react-router';

function page<M>(path: string, load: () => Promise<M>, name: keyof M): RouteObject {
  return { path, lazy: async () => ({ Component: (await load())[name] as ComponentType }) };
}

export const teacherRoutes: RouteObject[] = [
  page('/docente/recursos', () => import('@/features/teacher/ResourcesPage'), 'ResourcesPage'),
  page('/docente/ia', () => import('@/features/chat/StudentChatPage'), 'StudentChatPage'),
  page('/docente/actividades/nueva', () => import('@/features/teacher/NewActivityPage'), 'NewActivityPage'),
  page('/docente/calificar', () => import('@/features/teacher/AssessmentsPage'), 'AssessmentsPage'),
  page('/docente/tareas', () => import('@/features/assignments/AssignmentsPage'), 'AssignmentsPage'),
  page('/docente/tareas/nueva', () => import('@/features/assignments/NewAssignmentPage'), 'NewAssignmentPage'),
  page('/docente/tareas/:id', () => import('@/features/mvp/ReviewPage'), 'ReviewPage'),
  page('/docente/tareas/:id/lote', () => import('@/features/batch/BatchGradingPage'), 'BatchGradingPage'),
  page('/docente/clases', () => import('@/features/classes/TeacherClassesPage'), 'TeacherClassesPage'),
  page('/docente/clases/:id', () => import('@/features/classes/TeacherClassPage'), 'TeacherClassPage'),
  page('/docente/clases/:id/sesion', () => import('@/features/classes/LiveSessionPage'), 'LiveSessionPage'),
  page('/docente/alumnos/:id', () => import('@/features/classes/StudentDetailPage'), 'StudentDetailPage'),
  page('/docente/quizzes', () => import('@/features/quizzes/QuizzesPage'), 'QuizzesPage'),
  page('/docente/quizzes/nuevo', () => import('@/features/quizzes/NewQuizPage'), 'NewQuizPage'),
  page('/docente/quizzes/:id', () => import('@/features/quizzes/QuizReviewPage'), 'QuizReviewPage'),
  page('/docente/conceptos', () => import('@/features/concepts/ConceptsPage'), 'ConceptsPage'),
  page('/docente/materiales', () => import('@/features/materials/MaterialsPage'), 'MaterialsPage'),
  page('/docente/presentaciones', () => import('@/features/decks/DecksPage'), 'DecksPage'),
  page('/docente/presentaciones/:id', () => import('@/features/decks/DeckEditorPage'), 'DeckEditorPage'),
  page('/docente/notas', () => import('@/features/notes/NotesPage'), 'NotesPage'),
  page('/docente/monitor', () => import('@/features/insights/MonitorPage'), 'MonitorPage'),
  page('/docente/tendencias', () => import('@/features/insights/TrendsPage'), 'TrendsPage'),
  page('/docente/preguntas', () => import('@/features/insights/TopicsPage'), 'TopicsPage'),
  page('/docente/lecciones', () => import('@/features/lessons/LessonsPage'), 'LessonsPage'),
  page('/docente/lecciones/:id', () => import('@/features/lessons/LessonEditorPage'), 'LessonEditorPage'),
  page('/docente/exportar', () => import('@/features/exporter/ExportPage'), 'ExportPage'),
];
