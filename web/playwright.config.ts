import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT) || 4310;
const baseURL = `http://localhost:${PORT}`;

/**
 * Deterministic smoke suite (#41) and accessibility/responsive checks (#42).
 * Runs against `npm run dev:mock`: the API is served by the MSW mocks in the browser, so no
 * backend, database or AI calls are involved and every run sees the same seed data.
 *
 * The mock database lives in the page's memory. A full page load (page.goto, reload)
 * resets it, so multi-step flows switch users through the app's own logout and login.
 *
 * The AI diagnostic suite against the real backend lives in ../e2e.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL,
    locale: 'es-MX',
    timezoneId: 'America/Mexico_City',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    {
      name: 'mobile',
      use: { ...devices['Desktop Chrome'], viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true },
      testMatch: ['auth.spec.ts', 'public.spec.ts', 'a11y.spec.ts'],
    },
  ],
  webServer: {
    command: 'npm run dev:mock',
    url: baseURL,
    env: { PORT: String(PORT) },
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
