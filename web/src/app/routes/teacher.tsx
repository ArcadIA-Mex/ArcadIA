import type { RouteObject } from 'react-router';
import { gatedPage, page } from './lazy';
import { MVP_MODE } from '@/lib/env';

const newActivity = () => import('@/features/activities/NewActivityPage');
const assignments = () => import('@/features/assignments/AssignmentsPage');
const newAssignment = () => import('@/features/assignments/NewAssignmentPage');
const review = () => MVP_MODE ? import('@/features/mvp/ReviewPage') : import('@/features/assignments/ReviewPage');
const batch = () => import('@/features/batch/BatchGradingPage');
const classes = () => import('@/features/classes/TeacherClassesPage');
const classPage = () => import('@/features/classes/TeacherClassPage');
const live = () => import('@/features/classes/LiveSessionPage');
const studentDetail = () => import('@/features/classes/StudentDetailPage');
const quizzes = () => import('@/features/quizzes/QuizzesPage');
const newQuiz = () => import('@/features/quizzes/NewQuizPage');
const quizReview = () => import('@/features/quizzes/QuizReviewPage');
const concepts = () => import('@/features/concepts/ConceptsPage');
const materials = () => import('@/features/materials/MaterialsPage');
const decks = () => import('@/features/decks/DecksPage');
const deckEditor = () => import('@/features/decks/DeckEditorPage');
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
  { path: 'actividades/nueva', ...page(newActivity, 'NewActivityPage') },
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
  { path: 'quizzes/:id', ...page(quizReview, 'QuizReviewPage') },
  { path: 'conceptos', ...page(concepts, 'ConceptsPage') },
  { path: 'materiales', ...gatedPage('materials', materials, 'MaterialsPage') },
  { path: 'presentaciones', ...gatedPage('slides', decks, 'DecksPage') },
  { path: 'presentaciones/:id', ...gatedPage('slides', deckEditor, 'DeckEditorPage') },
  { path: 'notas', ...page(notes, 'NotesPage') },
  { path: 'monitor', ...page(monitor, 'MonitorPage') },
  { path: 'tendencias', ...gatedPage('trends', trends, 'TrendsPage') },
  { path: 'preguntas', ...gatedPage('topics', topics, 'TopicsPage') },
  { path: 'limites', ...page(limits, 'TeacherLimitsPage') },
  { path: 'lecciones', ...gatedPage('lessons', lessons, 'LessonsPage') },
  { path: 'lecciones/:id', ...gatedPage('lessons', lessonEditor, 'LessonEditorPage') },
  { path: 'exportar', ...page(exporter, 'ExportPage') },
];
