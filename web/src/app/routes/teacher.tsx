import type { RouteObject } from 'react-router';
import { page } from './lazy';

const assignments = () => import('@/features/assignments/AssignmentsPage');
const newAssignment = () => import('@/features/assignments/NewAssignmentPage');
const review = () => import('@/features/assignments/ReviewPage');
const batch = () => import('@/features/batch/BatchGradingPage');
const home = () => import('@/features/home/TeacherHome');

export const teacherRoutes: RouteObject[] = [
  { index: true, ...page(home, 'TeacherHome') },
  { path: 'tareas', ...page(assignments, 'AssignmentsPage') },
  { path: 'tareas/nueva', ...page(newAssignment, 'NewAssignmentPage') },
  { path: 'tareas/:id', ...page(review, 'ReviewPage') },
  { path: 'tareas/:id/lote', ...page(batch, 'BatchGradingPage') },
];
