import type { RouteObject } from 'react-router';
import { page } from './lazy';

const home = () => import('@/features/home/StudentHome');
const work = () => import('@/features/work/WorkPage');
const assignment = () => import('@/features/work/StudentAssignmentPage');

export const studentRoutes: RouteObject[] = [
  { index: true, ...page(home, 'StudentHome') },
  { path: 'trabajo', ...page(work, 'WorkPage') },
  { path: 'trabajo/tarea/:id', ...page(assignment, 'StudentAssignmentPage') },
];
