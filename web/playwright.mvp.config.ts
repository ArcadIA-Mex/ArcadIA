import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e-mvp',
  outputDir: './test-results-mvp',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: { baseURL: 'http://localhost:4311', actionTimeout: 10_000, trace: 'retain-on-failure', screenshot: 'only-on-failure', ...devices['Desktop Chrome'] },
  workers: 1,
  retries: 0,
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  webServer: [
    { command: `${process.env.BUN_BIN ?? 'bun'} tests/mvp-server.ts`, cwd: '../backend', url: 'http://127.0.0.1:3321/health', reuseExistingServer: false },
    { command: 'npm run dev', url: 'http://localhost:4311', env: { PORT: '4311', PUBLIC_API_URL: 'http://127.0.0.1:3321', PUBLIC_API_MOCKS: '0', PUBLIC_DEMO: '0' }, reuseExistingServer: false },
  ],
});
