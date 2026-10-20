import { defineConfig } from '@rsbuild/core';
import { pluginReact } from '@rsbuild/plugin-react';
import { existsSync } from 'node:fs';

export default defineConfig(({ command }) => {
  // Local-only gallery is optional; the final build never imports temp/.
  const preview = command === 'dev' && existsSync(new URL('./temp/preview/main.tsx', import.meta.url));
  return {
  plugins: [pluginReact()],
  resolve: { alias: { '@': './src' } },
  source: { entry: { index: preview ? './temp/preview/main.tsx' : './src/app/main.tsx' } },
  html: { title: preview ? 'ArcadIA · Fundamentos' : 'ArcadIA', lang: 'es' },
  server: { port: 3002, host: '127.0.0.1', historyApiFallback: true },
  output: { distPath: { root: 'dist' } },
  tools: {
    rspack: (config, { rspack }) => {
      // Browser exports write Blobs; these imports belong to pptxgenjs's Node-only path.
      config.plugins.push(new rspack.IgnorePlugin({ resourceRegExp: /^node:(fs|https)$/ }));
    },
  },
  };
});
