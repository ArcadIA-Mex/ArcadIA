import type { RouteObject } from 'react-router';
import { page } from './lazy';

const assignments = () => import('@/features/assignments/AssignmentsPage');
const newAssignment = () => import('@/features/assignments/NewAssignmentPage');
const review = () => import('@/features/assignments/ReviewPage');
const batch = () => import('@/features/batch/BatchGradingPage');
const classes = () => import('@/features/classes/TeacherClassesPage');
const classPage = () => import('@/features/classes/TeacherClassPage');
const live = () => import('@/features/classes/LiveSessionPage');
const studentDetail = () => import('@/features/classes/StudentDetailPage');
const quizzes = () => import('@/features/quizzes/QuizzesPage');
const newQuiz = () => import('@/features/quizzes/NewQuizPage');
const concepts = () => import('@/features/concepts/ConceptsPage');
const materials = () => import('@/features/materials/MaterialsPage');
const notes = () => import('@/features/notes/NotesPage');
const monitor = () => import('@/features/insights/MonitorPage');
const trends = () => import('@/features/insights/TrendsPage');
const topics = () => import('@/features/insights/TopicsPage');
const limits = () => import('@/features/insights/TeacherLimitsPage');
const lessons = () => import('@/features/lessons/LessonsPage');
const lessonEditor = () => import('@/features/lessons/LessonEditorPage');
const exporter = () => import('@/features/exporter/ExportPage');
const home = () => import('@/features/home/TeacherHome');

export const teacherRoutes: RouteObject[] = [
  { index: true, ...page(home, 'TeacherHome') },
  { path: 'tareas', ...page(assignments, 'AssignmentsPage') },
  { path: 'tareas/nueva', ...page(newAssignment, 'NewAssignmentPage') },
  { path: 'tareas/:id', ...page(review, 'ReviewPage') },
  { path: 'tareas/:id/lote', ...page(batch, 'BatchGradingPage') },
  { path: 'clases', ...page(classes, 'TeacherClassesPage') },
  { path: 'clases/:id', ...page(classPage, 'TeacherClassPage') },
  { path: 'clases/:id/sesion', ...page(live, 'LiveSessionPage') },
  { path: 'alumnos/:id', ...page(studentDetail, 'StudentDetailPage') },
  { path: 'quizzes', ...page(quizzes, 'QuizzesPage') },
  { path: 'quizzes/nuevo', ...page(newQuiz, 'NewQuizPage') },
  { path: 'conceptos', ...page(concepts, 'ConceptsPage') },
  { path: 'materiales', ...page(materials, 'MaterialsPage') },
  { path: 'notas', ...page(notes, 'NotesPage') },
  { path: 'monitor', ...page(monitor, 'MonitorPage') },
  { path: 'tendencias', ...page(trends, 'TrendsPage') },
  { path: 'preguntas', ...page(topics, 'TopicsPage') },
  { path: 'limites', ...page(limits, 'TeacherLimitsPage') },
  { path: 'lecciones', ...page(lessons, 'LessonsPage') },
  { path: 'lecciones/:id', ...page(lessonEditor, 'LessonEditorPage') },
  { path: 'exportar', ...page(exporter, 'ExportPage') },
];
