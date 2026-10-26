import { defineConfig } from '@playwright/test';
import base from './playwright.config';

if (process.env.E2E_BASE_URL)
  throw new Error('Proxy socket tests require the isolated local test servers');

// A second defineConfig argument concatenates webServer arrays instead of replacing them.
export default defineConfig({
  ...base,
  testMatch: '**/proxy.spec.ts',
  testIgnore: [],
  webServer: Array.isArray(base.webServer)
    ? base.webServer.map((server) => ({
        ...server,
        env: { ...server.env, E2E_AUTH_RATE_LIMIT: '2' },
      }))
    : base.webServer,
});
