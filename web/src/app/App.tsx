import { StudentChatPage } from '@/features/chat/StudentChatPage';
import { StudentWorkspace } from '@/features/work/StudentWorkspace';
import { StudentWorkPage } from '@/features/work/StudentWorkPage';
import { StudentAssignmentPage } from '@/features/work/StudentAssignmentPage';
import { StudentQuizPage } from '@/features/work/StudentQuizPage';
import { StudentDashboardPage } from '@/features/work/StudentDashboardPage';
import { StudentNotesPage } from '@/features/work/StudentNotesPage';
import { StudentSubjectPage } from '@/features/work/StudentSubjectPage';
import { StudentTextbookPage } from '@/features/work/StudentTextbookPage';
import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Link, Navigate, Outlet, RouterProvider, createBrowserRouter, useLocation } from 'react-router';
import type { RouteObject } from 'react-router';
import { AuthProvider, RequireRole, RedirectIfAuthed, useAuth, roleHome } from '@/auth';
import { ROLES } from '@/global';
import { I18nProvider, useI18n } from '@/i18n';
import { buttonClass, ConfirmProvider, ToastProvider } from '@/ui';
import { HomePage } from '@/features/site/HomePage';
import { LevelPage, PricingPage, ContactPage, LegalPage } from '@/features/site/PublicPages';
import { SiteLayout, siteStyles as s } from '@/features/site/SiteLayout';
import { AuthPage, GoogleCallbackPage } from '@/features/auth/AuthPages';
import { AccountPage } from '@/features/auth/AccountPage';
import { pendingRoutes } from './pendingRoutes';
import { NotFound } from './pages/SystemPages';
export { NotFound } from './pages/SystemPages';
import { TeacherDashboard } from '@/features/teacher/TeacherDashboard';
import { TeacherWorkspace } from '@/features/teacher/TeacherWorkspace';
import { teacherRoutes } from './teacherRoutes';
import { studentRoutes } from './studentRoutes';
import { adminRoutes } from './adminRoutes';
import { AdminDashboard } from '@/features/admin/AdminDashboard';
import { AdminWorkspace } from '@/features/admin/AdminLayout';

export function Providers({children, client}: {children:ReactNode; client:QueryClient}) {
  return <I18nProvider><QueryClientProvider client={client}><AuthProvider><FeedbackProviders>{children}</FeedbackProviders></AuthProvider></QueryClientProvider></I18nProvider>;
}
function FeedbackProviders({children}: {children:ReactNode}) {
  const { t } = useI18n();
  return <ToastProvider closeLabel={t('ui.close')}><ConfirmProvider defaultLabels={{confirm:t('ui.confirm'),cancel:t('ui.cancel')}}>{children}</ConfirmProvider></ToastProvider>;
}
function RouteEffects() {
  const location = useLocation();
  const { t } = useI18n();
  useEffect(() => {
    document.title = `ArcadIA · ${location.pathname === '/ingresar' ? t('auth.login.title') : location.pathname === '/registro' ? t('auth.register.title') : t('v2.home')}`;
  },[location.pathname,t]);
  useEffect(() => {
    if (location.hash) { document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView(); }
    else { window.scrollTo(0,0); document.getElementById('main-content')?.focus({preventScroll:true}); }
  },[location.pathname,location.search,location.hash]);
  return <Outlet />;
}
function PendingPage() {
  const {t, locale} = useI18n(); const {user} = useAuth();
  return <SiteLayout><div className={s.content}><h1>{t('v2.pendingTitle')}</h1><p>{t('v2.pendingBody')}</p>{user?.role === 'docente' && <p><Link className={buttonClass()} to="/docente/calificar">{locale === 'es' ? 'Calificar trabajos' : 'Grade assignments'}</Link></p>}{user?.role === 'admin' && <p><Link className={buttonClass()} to="/admin/limites">{t('caps.title')}</Link></p>}{user && <div><Link className={`${buttonClass()} ${s.pill}`} to={`${roleHome(user.role)}/cuenta`}>{t('v2.settings')}</Link></div>}</div></SiteLayout>;
}
function RouteError() {
  const {t} = useI18n();
  return <div className={s.site}><div className={s.content} role="alert"><h1>{t('errors.crashTitle')}</h1><p>{t('errors.crashBody')}</p><a href="/">{t('v2.backHome')}</a></div></div>;
}
export function buildRoutes(): RouteObject[] {
  return [{element:<RouteEffects />, errorElement:<RouteError />, children:[
    {path:'/',element:<HomePage />},
    {path:'/secundaria',element:<LevelPage level="secundaria" />},
    {path:'/preparatoria',element:<LevelPage level="preparatoria" />},
    {path:'/precios',element:<PricingPage />},
    {path:'/contacto',element:<ContactPage />},
    {path:'/privacidad',element:<LegalPage kind="privacy" />},
    {path:'/terminos',element:<LegalPage kind="terms" />},
    {path:'/ingresar',element:<RedirectIfAuthed><AuthPage /></RedirectIfAuthed>},
    {path:'/ingresar/google',element:<RedirectIfAuthed><GoogleCallbackPage /></RedirectIfAuthed>},
    {path:'/registro',element:<RedirectIfAuthed><AuthPage register /></RedirectIfAuthed>},
    {path:'/docente',element:<RequireRole role="docente"><TeacherDashboard /></RequireRole>},
    {element:<RequireRole role="docente"><TeacherWorkspace /></RequireRole>, children:teacherRoutes},
    // Limits moved from teacher to admin; old teacher links land on the dashboard.
    {path:'/docente/limites', element:<Navigate to="/docente" replace />},
    {path:'/admin', element:<RequireRole role="admin"><AdminDashboard /></RequireRole>},
    {element:<RequireRole role="admin"><AdminWorkspace /></RequireRole>, children:adminRoutes},
    {element:<RequireRole role="estudiante"><StudentWorkspace /></RequireRole>, children:[
      {path:'/estudiante', element:<StudentDashboardPage />},
      {path:'/estudiante/agentes', element:<StudentChatPage />},
      {path:'/estudiante/agentes/:agent', element:<StudentChatPage />},
      {path:'/estudiante/notas', element:<StudentNotesPage />},
      {path:'/estudiante/materias/:subject', element:<StudentSubjectPage />},
      {path:'/estudiante/materias/:subject/seccion/:sectionId', element:<StudentTextbookPage />},
      {path:'/estudiante/trabajo', element:<StudentWorkPage />},
      {path:'/estudiante/trabajo/tarea/:id', element:<StudentAssignmentPage />},
      {path:'/estudiante/trabajo/quiz/:id', element:<StudentQuizPage />},
      ...studentRoutes,
    ]},
    ...ROLES.flatMap(role => [
      ...pendingRoutes[role].map(path => ({path,element:<RequireRole role={role}><PendingPage /></RequireRole>})),
      {path:`/${role}/cuenta`,element:<RequireRole role={role}><AccountPage /></RequireRole>},
      {path:`/${role}/*`,element:<RequireRole role={role}><NotFound /></RequireRole>},
    ]),
    {path:'*',element:<NotFound />},
  ]}];
}
const queryClient = new QueryClient({defaultOptions:{queries:{retry:false}}});
// Created lazily so tests can use a memory router without a second history listener.
let browserRouter: ReturnType<typeof createBrowserRouter> | undefined;
export function App() {
  browserRouter ??= createBrowserRouter(buildRoutes());
  return <Providers client={queryClient}><RouterProvider router={browserRouter} /></Providers>;
}
// Optional temporary specimens need providers but do not become product routes.
export function PreviewProviders({children}: {children:ReactNode}) {return <Providers client={queryClient}><BrowserRouter>{children}</BrowserRouter></Providers>;}
