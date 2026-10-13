import type { ComponentType } from 'react';
import { createElement, lazy } from 'react';
import type { RouteObject } from 'react-router';
import type { FeatureKey } from '@/api/proposed';
import { FeatureGate } from '@/flags';

/** A route whose screen is loaded on demand (one chunk per feature). */
export function page<M extends Record<string, unknown>>(load: () => Promise<M>, name: keyof M & string): Pick<RouteObject, 'lazy'> {
  return {
    lazy: async () => ({ Component: (await load())[name] as ComponentType }),
  };
}

/**
 * A route behind a per-school feature flag. Unlike `page()`, the chunk is not fetched by the
 * router: it loads only when FeatureGate renders it, i.e. when the flag is 'on'.
 */
export function gatedPage<M extends Record<string, unknown>>(feature: FeatureKey, load: () => Promise<M>, name: keyof M & string): Pick<RouteObject, 'element'> {
  const Page = lazy(async () => ({ default: (await load())[name] as ComponentType }));
  return { element: createElement(FeatureGate, { feature, children: createElement(Page) }) };
}
