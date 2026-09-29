import type { RouteObject } from 'react-router';
import { page } from './lazy';

const home = () => import('@/features/home/StudentHome');

export const studentRoutes: RouteObject[] = [
  { index: true, ...page(home, 'StudentHome') },
];
