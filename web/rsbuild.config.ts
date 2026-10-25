import { existsSync } from 'node:fs';
import { defineConfig } from '@rsbuild/core';
import { pluginReact } from '@rsbuild/plugin-react';

if (process.env.NODE_ENV === 'production' && process.env.PUBLIC_API_MOCKS !== '1') {
  const apiUrl = process.env.PUBLIC_API_URL?.trim();
  if (!apiUrl) throw new Error('PUBLIC_API_URL is required for a live production build.');
  const parsed = new URL(apiUrl);
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
    throw new Error('PUBLIC_API_URL must be an HTTP(S) URL without credentials.');
  }
}

/**
 * Two builds from one config:
 * - `web`: the browser app (SPA) → dist/client, served as Cloudflare static assets.
 * - `worker`: a Cloudflare Worker → dist/worker/index.js that server-renders the
 *   public homepage and hands every other path to the static assets (SPA fallback).
 * CSS module class names and asset URLs are identical in both builds, so the
 * server-rendered markup uses the browser build's stylesheet and images.
 */
export default defineConfig(({ command }) => {
  // Local-only design gallery is optional; the final build never imports temp/.
  const preview = command === 'dev' && existsSync(new URL('./temp/preview/main.tsx', import.meta.url));
  return {
    plugins: [pluginReact()],
    // Rsbuild 2 compiles dynamic imports on first request in dev. Routes that share modules
    // could then load a chunk before a module it needs, crashing the page on a cold dev
    // server. Compile everything up front.
    dev: { lazyCompilation: false },
    resolve: {
      alias: { '@': './src' },
    },
    html: {
      title: preview ? 'ArcadIA · Fundamentos' : 'ArcadIA',
      lang: 'es',
      favicon: './src/assets/brand/mascot-preparatoria.png',
      meta: {
        description: 'ArcadIA: plataforma educativa con IA para México, basada en los libros de texto de la SEP.',
        'theme-color': '#fdf7e1',
        google: 'notranslate',
      },
    },
    output: {
      // Hidden source maps for error monitoring; browsers never load them.
      sourceMap: { js: process.env.NODE_ENV === 'production' ? 'hidden-source-map' : 'cheap-module-source-map' },
    },
    environments: {
      web: {
        source: { entry: { index: preview ? './temp/preview/main.tsx' : './src/app/main.tsx' } },
        output: { target: 'web', distPath: { root: 'dist/client' } },
        tools: {
          // pptxgenjs only imports these when running under Node; in the browser it writes Blobs.
          rspack: (config, { rspack }) => {
            config.plugins.push(new rspack.IgnorePlugin({ resourceRegExp: /^node:(fs|https)$/ }));
          },
        },
      },
      worker: {
        source: { entry: { index: './src/worker/index.tsx' } },
        output: {
          target: 'web-worker',
          // Cloudflare module Workers need `export default { fetch }`.
          module: true,
          distPath: { root: 'dist/worker', js: '' },
          // Worker entry keeps a fixed name; imported assets keep the same hashed
          // names as the browser build so server-rendered <img> URLs resolve.
          filename: { js: '[name].js' },
          emitCss: false,
          emitAssets: false,
          sourceMap: false,
        },
        performance: { chunkSplit: { strategy: 'all-in-one' } },
        tools: {
          htmlPlugin: false,
          rspack: (config, { rspack }) => {
            config.output = { ...config.output, library: { type: 'module' } };
            config.plugins.push(new rspack.IgnorePlugin({ resourceRegExp: /^node:(fs|https)$/ }));
          },
        },
      },
    },
    server: {
      // 3002 matches the backend ALLOWED_ORIGINS in the README; override with PORT.
      port: Number(process.env.PORT) || 3002,
      // SPA fallback so deep links like /docente/tareas load on refresh. Book titles contain
      // dots ("…. Segundo grado"), so URLs with a dot are app routes too, not files.
      historyApiFallback: { disableDotRule: true },
    },
  };
});
