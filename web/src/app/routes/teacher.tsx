import type { RouteObject } from 'react-router';
import { page } from './lazy';

const home = () => import('@/features/home/TeacherHome');

export const teacherRoutes: RouteObject[] = [
  { index: true, ...page(home, 'TeacherHome') },
];
