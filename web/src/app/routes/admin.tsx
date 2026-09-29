import type { RouteObject } from 'react-router';
import { page } from './lazy';

const home = () => import('@/features/home/AdminHome');
const users = () => import('@/features/admin/UsersPage');
const classes = () => import('@/features/admin/ClassesPage');
const classDetail = () => import('@/features/admin/ClassDetailPage');
const caps = () => import('@/features/admin/CapsPage');
const analytics = () => import('@/features/admin/AnalyticsPage');
const insights = () => import('@/features/admin/InsightsPage');
const books = () => import('@/features/textbooks/TextbooksPage');
const staff = () => import('@/features/textbooks/StaffReviewPage');

export const adminRoutes: RouteObject[] = [
  { index: true, ...page(home, 'AdminHome') },
  { path: 'usuarios', ...page(users, 'UsersPage') },
  { path: 'clases', ...page(classes, 'ClassesPage') },
  { path: 'clases/:id', ...page(classDetail, 'ClassDetailPage') },
  { path: 'limites', ...page(caps, 'CapsPage') },
  { path: 'analitica', ...page(analytics, 'AnalyticsPage') },
  { path: 'aprendizaje', ...page(insights, 'InsightsPage') },
  { path: 'libros', ...page(books, 'TextbooksPage') },
  { path: 'libros/revision', ...page(staff, 'StaffReviewPage') },
];
