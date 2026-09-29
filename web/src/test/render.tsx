import { render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { ApiUser } from '@/api';
import { tokenStore } from '@/api';
import { Providers, createQueryClient } from '@/app/Providers';
import { buildRoutes } from '@/app/router';
import { demoUsers } from '@/mocks/data';

/** Start a session as a demo user (same storage the app reads on boot). */
export function signIn(email: keyof typeof demoUsers | string) {
  const user = demoUsers[email] as ApiUser;
  tokenStore.set(`mock.${user.email}`);
  window.localStorage.setItem('arcadia.user.v3', JSON.stringify({ ...user, schoolType: 'secundaria' }));
  return user;
}

/** Render the full app (providers + routes) at a path. */
export function renderApp(path: string) {
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({ queries: { retry: false } });
  const router = createMemoryRouter(buildRoutes(), { initialEntries: [path] });
  const utils = render(
    <Providers queryClient={queryClient} locale="es">
      <RouterProvider router={router} />
    </Providers>,
  );
  return { ...utils, router };
}

