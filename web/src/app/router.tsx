import type { RouteObject } from 'react-router';
import {
  LoginPage,
  NotFound,
  PublicHome,
  RegisterPage,
  RoleHome,
  RoleLayout,
  RouteError,
} from './routes/placeholders';

const ROLES = ['estudiante', 'docente', 'admin'] as const;

/**
 * Role-prefixed routes. Expo served every role's home at /home and picked the
 * screen after auth loaded, which bounced hard refreshes to login.
 */
export const routes: RouteObject[] = [
  {
    errorElement: <RouteError />,
    children: [
      { path: '/', element: <PublicHome /> },
      { path: '/ingresar', element: <LoginPage /> },
      { path: '/registro', element: <RegisterPage /> },
      ...ROLES.map((role) => ({
        path: `/${role}`,
        element: <RoleLayout role={role} />,
        children: [{ index: true, element: <RoleHome role={role} /> }],
      })),
      { path: '*', element: <NotFound /> },
    ],
  },
];
