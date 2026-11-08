import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT) || 4330;
const baseURL = `http://localhost:${PORT}`;

/**
 * Screenshot checks for the main teacher and student screens, so layout drift shows up in CI.
 * Baselines are Linux renders from the Playwright Docker image that the `web-visual` CI job also
 * uses, so they are not compared on macOS. Check them with `npm run e2e:visual:docker` and refresh them with `npm run e2e:visual:update`
 * (needs Docker). Runs against the MSW mocks with a fixed clock, so the data is the same each run.
 */
export default defineConfig({
  testDir: './e2e-visual',
  snapshotPathTemplate: '{testDir}/__screenshots__/{projectName}/{arg}{ext}',
  timeout: 60_000,
  expect: { timeout: 10_000, toHaveScreenshot: { maxDiffPixelRatio: 0.002, animations: 'disabled', caret: 'hide' } },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never', outputFolder: 'playwright-report/visual' }]] : [['list']],
  outputDir: 'test-results/visual',
  use: { baseURL, locale: 'es-MX', timezoneId: 'America/Mexico_City', trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', use: { ...devices['Desktop Chrome'], viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true } },
  ],
  webServer: {
    command: 'npm run dev:mock',
    url: baseURL,
    env: { PORT: String(PORT) },
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
