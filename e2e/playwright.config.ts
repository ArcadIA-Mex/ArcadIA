import { defineConfig } from '@playwright/test';
import { existsSync, readFileSync } from 'fs';

/**
 * Bun auto-loads .env for files it runs directly, but Playwright's test
 * runner is a Node subprocess one level down — that auto-load never reaches
 * it. Parse it by hand rather than add a dependency for four KEY=VALUE lines.
 */
function loadDotEnv(path = '.env') {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, 'utf-8').split('\n')) {
    const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
    if (!match) continue;
    const [, key, rawValue = ''] = match;
    if (process.env[key] === undefined) {
      process.env[key] = rawValue.replace(/^['"]|['"]$/g, '');
    }
  }
}
loadDotEnv();

/**
 * Diagnostic suite for the CTO task list (TASK-01..08). These are not
 * pass/fail correctness tests — AI generation is non-deterministic and the
 * point is for a human to watch the browser and read the logged output, not
 * for CI to assert on it. Run headed, one worker, generous timeouts (real AI
 * calls against the real running backend, sometimes 15-20s+).
 */
export default defineConfig({
  testDir: './tests',
  globalSetup: './global-setup.ts',
  timeout: 180_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    // The web app (web/, `npm run dev`) on port 3002, which the backend's CORS allows by default.
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3002',
    // The specs match Spanish UI text; the app follows the browser language otherwise.
    locale: 'es-MX',
    // Headed by default so a human can watch, but overridable for
    // environments with no display (CI, sandboxed agents).
    headless: process.env.E2E_HEADLESS === '1',
    viewport: { width: 1440, height: 1000 },
    actionTimeout: 20_000,
    navigationTimeout: 30_000,
    screenshot: 'on',
    video: 'retain-on-failure',
    launchOptions: { slowMo: 150 },
  },
});
