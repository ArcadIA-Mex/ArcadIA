import type { RouteObject } from 'react-router';
import { gatedPage, page } from './lazy';
import { MVP_MODE } from '@/lib/env';

const home = () => import('@/features/home/AdminHome');
const users = () => import('@/features/admin/UsersPage');
const classes = async () => ({ ClassesPage: MVP_MODE ? (await import('@/features/mvp/ClassesPage')).ClassesPage : (await import('@/features/admin/ClassesPage')).ClassesPage });
const classDetail = async () => ({ ClassDetailPage: MVP_MODE ? (await import('@/features/mvp/ClassesPage')).ClassDetailPage : (await import('@/features/admin/ClassDetailPage')).ClassDetailPage });
const caps = () => import('@/features/admin/CapsPage');
const analytics = () => import('@/features/admin/AnalyticsPage');
const insights = () => import('@/features/admin/InsightsPage');
const books = () => import('@/features/textbooks/TextbooksPage');
const staff = () => import('@/features/textbooks/StaffReviewPage');
const consentForm = () => import('@/features/admin/ConsentFormPage');

export const adminRoutes: RouteObject[] = [
  { index: true, ...page(home, 'AdminHome') },
  { path: 'usuarios', ...page(users, 'UsersPage') },
  { path: 'consentimiento', ...page(consentForm, 'ConsentFormPage') },
  { path: 'clases', ...page(classes, 'ClassesPage') },
  { path: 'clases/:id', ...page(classDetail, 'ClassDetailPage') },
  { path: 'limites', ...page(caps, 'CapsPage') },
  { path: 'analitica', ...page(analytics, 'AnalyticsPage') },
  { path: 'aprendizaje', ...gatedPage('learning_insights', insights, 'InsightsPage') },
  { path: 'libros', ...page(books, 'TextbooksPage') },
  { path: 'libros/revision', ...page(staff, 'StaffReviewPage') },
];
