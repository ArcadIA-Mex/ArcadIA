import type { RouteObject } from 'react-router';
import { page } from './lazy';

const home = () => import('@/features/home/AdminHome');

export const adminRoutes: RouteObject[] = [
  { index: true, ...page(home, 'AdminHome') },
];
