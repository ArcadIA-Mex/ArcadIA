import type { RouteObject } from 'react-router';
import { lazyPage as page } from './lazyPage';

export const teacherRoutes: RouteObject[] = [
  page('/docente/calificar/subir', () => import('@/features/teacher/MassGradingPage'), 'MassGradingPage'),
  page('/docente/calendario', () => import('@/features/calendar/CalendarPage'), 'CalendarPage'),
  page('/docente/recursos', () => import('@/features/teacher/ResourcesPage'), 'ResourcesPage'),
  page('/docente/lecciones', () => import('@/features/lessons/LessonsPage'), 'LessonsPage'),
  page('/docente/lecciones/:id', () => import('@/features/lessons/LessonEditorPage'), 'LessonEditorPage'),
  page('/docente/ia', () => import('@/features/assistant/TeacherAssistantPage'), 'TeacherAssistantPage'),
  page('/docente/actividades/nueva', () => import('@/features/teacher/NewActivityPage'), 'NewActivityPage'),
  page('/docente/calificar', () => import('@/features/teacher/AssessmentsPage'), 'AssessmentsPage'),
  page('/docente/tareas', () => import('@/features/assignments/AssignmentsPage'), 'AssignmentsPage'),
  page('/docente/tareas/nueva', () => import('@/features/assignments/NewAssignmentPage'), 'NewAssignmentPage'),
  page('/docente/tareas/:id', () => import('@/features/assignments/ReviewPage'), 'ReviewPage'),
  page('/docente/clases', () => import('@/features/classes/TeacherClassesPage'), 'TeacherClassesPage'),
  page('/docente/clases/:id', () => import('@/features/classes/TeacherClassPage'), 'TeacherClassPage'),
  page('/docente/clases/:id/sesion', () => import('@/features/classes/LiveSessionPage'), 'LiveSessionPage'),
  page('/docente/alumnos/:id', () => import('@/features/classes/StudentDetailPage'), 'StudentDetailPage'),
  page('/docente/quizzes', () => import('@/features/quizzes/QuizzesPage'), 'QuizzesPage'),
  page('/docente/quizzes/nuevo', () => import('@/features/quizzes/NewQuizPage'), 'NewQuizPage'),
  page('/docente/quizzes/:id', () => import('@/features/quizzes/QuizReviewPage'), 'QuizReviewPage'),
  page('/docente/conceptos', () => import('@/features/concepts/ConceptsPage'), 'ConceptsPage'),
  page('/docente/notas', () => import('@/features/notes/NotesPage'), 'NotesPage'),
  page('/docente/monitor', () => import('@/features/insights/MonitorPage'), 'MonitorPage'),
  page('/docente/tendencias', () => import('@/features/insights/TrendsPage'), 'TrendsPage'),
  page('/docente/preguntas', () => import('@/features/insights/TopicsPage'), 'TopicsPage'),
  page('/docente/exportar', () => import('@/features/exporter/ExportPage'), 'ExportPage'),
];
