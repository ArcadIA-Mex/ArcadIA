import type { ComponentType } from 'react';
import type { RouteObject } from 'react-router';

/** A route whose screen is loaded on demand (one chunk per feature). */
export function page<M extends Record<string, unknown>>(load: () => Promise<M>, name: keyof M & string): Pick<RouteObject, 'lazy'> {
  return {
    lazy: async () => ({ Component: (await load())[name] as ComponentType }),
  };
}
