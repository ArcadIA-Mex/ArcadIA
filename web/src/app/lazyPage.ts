import type { ComponentType } from 'react';
import type { RouteObject } from 'react-router';

/** A route whose page component lives in its own chunk and only loads when the route is visited. */
export function lazyPage<M>(path: string, load: () => Promise<M>, name: keyof M): RouteObject {
  return { path, lazy: async () => ({ Component: (await load())[name] as ComponentType }) };
}
