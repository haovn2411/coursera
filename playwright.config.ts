import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: './e2e',
  testIgnore: '**/proxy.spec.ts',
  fullyParallel: false,
  workers: 1,
  timeout: 60000,
  reporter: 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3000',
    trace: 'retain-on-failure',
    channel: process.env.PLAYWRIGHT_CHANNEL,
    launchOptions: { chromiumSandbox: true },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : [
        {
          command: 'exec node scripts/test-api.cjs',
          url: 'http://localhost:4000/api/health/ready',
          reuseExistingServer: false,
          timeout: 30000,
          gracefulShutdown: { signal: 'SIGTERM', timeout: 5000 },
        },
        {
          command: 'exec node server.mjs',
          cwd: './apps/web',
          url: 'http://localhost:3000',
          reuseExistingServer: false,
          timeout: 30000,
          gracefulShutdown: { signal: 'SIGTERM', timeout: 5000 },
        },
      ],
});
