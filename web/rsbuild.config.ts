import { defineConfig } from '@rsbuild/core';
import { pluginReact } from '@rsbuild/plugin-react';

export default defineConfig({
  plugins: [pluginReact()],
  source: {
    entry: { index: './src/app/main.tsx' },
  },
  resolve: {
    alias: { '@': './src' },
  },
  html: {
    title: 'ArcadIA',
    lang: 'es',
  },
  server: {
    port: Number(process.env.PORT) || 3000,
    // SPA fallback so deep links like /docente/tareas load on refresh.
    historyApiFallback: true,
  },
});
