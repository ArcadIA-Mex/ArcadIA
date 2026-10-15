import type { RouteObject } from 'react-router';
import type { Role } from '@/auth';
import { RedirectIfAuthed, RequireRole, ROLES } from '@/auth';
import { AccountPage } from '@/features/auth/AccountPage';
import { LoginPage } from '@/features/auth/LoginPage';
import { RegisterPage } from '@/features/auth/RegisterPage';
import { CenteredSpinner } from '@/ui';
import { page } from './routes/lazy';
import { NotFound, RouteError } from './pages/SystemPages';
import { HomePage } from '@/features/site/HomePage';
import { adminRoutes } from './routes/admin';
import { studentRoutes } from './routes/student';
import { teacherRoutes } from './routes/teacher';
import { AppShell } from './shell/AppShell';
import { MVP_MODE } from '@/lib/env';

const publicPages = () => import('@/features/site/PublicPages');

const ROLE_ROUTES: Record<Role, RouteObject[]> = {
  estudiante: studentRoutes,
  docente: teacherRoutes,
  admin: adminRoutes,
};

const DEFERRED: Record<Role, string[]> = {
  estudiante: ['trabajo/quiz/:id'],
  docente: ['quizzes', 'quizzes/nuevo', 'quizzes/:id', 'tareas/:id/lote', 'notas', 'conceptos', 'limites', 'exportar'],
  admin: ['limites', 'analitica', 'libros', 'libros/revision', 'consentimiento'],
};

/**
 * Role-prefixed routes. Expo served every role's home at /home and picked the
 * screen after auth loaded, which bounced hard refreshes to login.
 */
export function buildRoutes({ dev = false }: { dev?: boolean } = {}): RouteObject[] {
  return [
    {
      errorElement: <RouteError />,
      hydrateFallbackElement: <CenteredSpinner label="…" />,
      children: [
        { path: '/', element: <HomePage /> },
        { path: '/secundaria', ...page(publicPages, 'SecundariaPage') },
        { path: '/preparatoria', ...page(publicPages, 'PreparatoriaPage') },
        { path: '/precios', ...page(publicPages, 'PricingPage') },
        { path: '/contacto', ...page(publicPages, 'ContactPage') },
        { path: '/privacidad', ...page(publicPages, 'PrivacyPage') },
        { path: '/terminos', ...page(publicPages, 'TermsPage') },
        { path: '/ingresar', element: <RedirectIfAuthed><LoginPage /></RedirectIfAuthed> },
        { path: '/registro', element: <RedirectIfAuthed><RegisterPage /></RedirectIfAuthed> },
        ...ROLES.map((role): RouteObject => {
          return {
            path: `/${role}`,
            element: (
              <RequireRole role={role}>
                <AppShell role={role} />
              </RequireRole>
            ),
            children: [{
              errorElement: <RouteError />,
              children: [
                ...ROLE_ROUTES[role].map(route => MVP_MODE && DEFERRED[role].includes(route.path ?? '')
                  ? { path: route.path, ...page(() => import('@/features/mvp/DeferredPage'), 'DeferredPage') }
                  : route),
                { path: 'cuenta', element: <AccountPage /> },
                { path: '*', element: <NotFound /> },
              ],
            }],
          };
        }),
        ...(dev
          ? [
              { path: '/dev/tokens', ...page(() => import('./dev/TokensPage'), 'TokensPage') },
              { path: '/dev/ui', ...page(() => import('./dev/UiPage'), 'UiPage') },
            ]
          : []),
        { path: '*', element: <NotFound /> },
      ],
    },
  ];
}
