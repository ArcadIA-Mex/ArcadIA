import { defineConfig } from '@rsbuild/core';
import { pluginReact } from '@rsbuild/plugin-react';

/**
 * Two builds from one config:
 * - `web`: the browser app (SPA) → dist/client, served as Cloudflare static assets.
 * - `worker`: a Cloudflare Worker → dist/worker/index.js that server-renders the
 *   public homepage and hands every other path to the static assets (SPA fallback).
 * CSS module class names and asset URLs are identical in both builds, so the
 * server-rendered markup uses the browser build's stylesheet and images.
 */
export default defineConfig({
  plugins: [pluginReact()],
  resolve: {
    alias: { '@': './src' },
  },
  html: {
    title: 'ArcadIA',
    lang: 'es',
    favicon: './src/assets/brand/mascot-preparatoria.png',
    meta: {
      description: 'ArcadIA: plataforma educativa con IA para México, basada en los libros de texto de la SEP.',
      'theme-color': '#fdf7e1',
    },
  },
  output: {
    // Hidden source maps for error monitoring; browsers never load them.
    sourceMap: { js: process.env.NODE_ENV === 'production' ? 'hidden-source-map' : 'cheap-module-source-map' },
  },
  environments: {
    web: {
      source: { entry: { index: './src/app/main.tsx' } },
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
        rspack: { output: { library: { type: 'module' } } },
      },
    },
  },
  server: {
    port: Number(process.env.PORT) || 3000,
    // SPA fallback so deep links like /docente/tareas load on refresh.
    historyApiFallback: true,
  },
});
