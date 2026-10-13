import { render } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { ApiUser } from '@/api';
import { tokenStore } from '@/api';
import { Providers, createQueryClient } from '@/app/Providers';
import { buildRoutes } from '@/app/router';
import type { FeatureKey, SchoolFeatures } from '@/api/proposed';
import { DEFAULT_FEATURES, FEATURE_KEYS } from '@/api/proposed';
import { demoUsers } from '@/mocks/data';
import { api } from '@/mocks/handlers/util';
import { server } from '@/mocks/server';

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

/** Turns school feature flags 'on' for this test (all of them when no keys are given). */
export function enableFeatures(...keys: FeatureKey[]) {
  const on = Object.fromEntries((keys.length ? keys : FEATURE_KEYS).map((k) => [k, 'on'])) as Partial<SchoolFeatures>;
  server.use(http.get(api('/school/features'), () => HttpResponse.json({ ...DEFAULT_FEATURES, ...on })));
}
