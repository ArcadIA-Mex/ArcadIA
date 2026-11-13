import { StudentWorkspace, StudentWorkspaceFallback } from '@/features/work/StudentWorkspace';
import { StudentDashboardPage } from '@/features/work/StudentDashboardPage';
import { useEffect, useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Navigate, Outlet, RouterProvider, createBrowserRouter, isRouteErrorResponse, useLocation, useRouteError } from 'react-router';
import type { RouteObject } from 'react-router';
import { AuthProvider, RequireRole, RedirectIfAuthed, useAuth } from '@/auth';
import { ROLES } from '@/global';
import type { Role } from '@/global';
import { I18nProvider, useI18n } from '@/i18n';
import { CenteredSpinner, ConfirmProvider, ToastProvider } from '@/ui';
import { HomePage } from '@/features/site/HomePage';
import { LevelPage, PricingPage, ContactPage, LegalPage } from '@/features/site/PublicPages';
import { siteStyles as s } from '@/features/site/SiteLayout';
import { AuthPage, GoogleCallbackPage } from '@/features/auth/AuthPages';
import { AccountPage } from '@/features/auth/AccountPage';
import { NotFound } from './pages/SystemPages';
import { TeacherDashboard } from '@/features/teacher/TeacherDashboard';
import { TeacherWorkspace, TeacherWorkspaceFallback } from '@/features/teacher/TeacherWorkspace';
import { teacherRoutes } from './teacherRoutes';
import { studentRoutes } from './studentRoutes';
import { adminRoutes } from './adminRoutes';
import { AdminDashboard } from '@/features/admin/AdminDashboard';
import { AdminWorkspace, AdminWorkspaceFallback } from '@/features/admin/AdminLayout';
import { reportError } from '@/lib/monitoring';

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
  // A layout effect runs before every page's own effects, so a page that names its tab wins.
  useLayoutEffect(() => {
    document.title = `ArcadIA · ${location.pathname === '/ingresar' ? t('auth.login.title') : location.pathname === '/registro' ? t('auth.register.title') : t('v2.home')}`;
  },[location.pathname,t]);
  useEffect(() => {
    if (location.hash) { document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView(); }
    else { window.scrollTo(0,0); document.getElementById('main-content')?.focus({preventScroll:true}); }
  },[location.pathname,location.search,location.hash]);
  return <Outlet />;
}
/**
 * Workspace pages load their code on first visit. On a direct load or refresh the router has nothing
 * to show until that code arrives, so show the workspace with placeholder shapes instead of a blank
 * page. Before the session is known, or for another role, a spinner keeps the wrong shell from flashing.
 */
function WorkspaceFallback({ role, children }: { role: Role; children: ReactNode }) {
  const { user } = useAuth();
  const { t } = useI18n();
  return user?.role === role ? <>{children}</> : <CenteredSpinner label={t('ui.loading')} />;
}
// Error objects already reported, so a remount showing the same error doesn't send a second beacon.
const reportedRouteErrors = new WeakSet<object>();
const NOT_REPORTED = Symbol('not-reported');
export function RouteError() {
  const {t} = useI18n();
  const error = useRouteError();
  // Covers thrown strings and numbers too, which a WeakSet can't hold (StrictMode runs the effect twice).
  const reportedHere = useRef<unknown>(NOT_REPORTED);
  useEffect(() => {
    if (Object.is(reportedHere.current, error)) return;
    reportedHere.current = error;
    // Objects (Errors and route responses) are also remembered across remounts.
    if (typeof error === 'object' && error !== null) {
      if (reportedRouteErrors.has(error)) return;
      reportedRouteErrors.add(error);
    }
    if (isRouteErrorResponse(error)) {
      // A thrown 4xx response is an expected outcome, not a crash.
      if (error.status < 500) return;
      // A response isn't an Error; reporting it as-is would read "[object Object]".
      const failure = new Error(`Route responded ${error.status}${error.statusText ? ` ${error.statusText}` : ''}`);
      failure.name = 'RouteErrorResponse';
      reportError(failure, {source:'route', status:error.status});
      return;
    }
    reportError(error, {source:'route'});
  },[error]);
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
    {element:<RequireRole role="docente"><TeacherWorkspace /></RequireRole>, hydrateFallbackElement:<WorkspaceFallback role="docente"><TeacherWorkspaceFallback /></WorkspaceFallback>, children:teacherRoutes},
    // Limits moved from teacher to admin; old teacher links land on the dashboard.
    {path:'/docente/limites', element:<Navigate to="/docente" replace />},
    {path:'/admin', element:<RequireRole role="admin"><AdminDashboard /></RequireRole>},
    {element:<RequireRole role="admin"><AdminWorkspace /></RequireRole>, hydrateFallbackElement:<WorkspaceFallback role="admin"><AdminWorkspaceFallback /></WorkspaceFallback>, children:adminRoutes},
    {element:<RequireRole role="estudiante"><StudentWorkspace /></RequireRole>, hydrateFallbackElement:<WorkspaceFallback role="estudiante"><StudentWorkspaceFallback /></WorkspaceFallback>, children:[
      {path:'/estudiante', element:<StudentDashboardPage />},
      ...studentRoutes,
    ]},
    ...ROLES.flatMap(role => [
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
