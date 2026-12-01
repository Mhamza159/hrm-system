// Playwright E2E. Expects the isolated e2e backend on :5055 (backend: npm run e2e:server).
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  // Dev server proxies to a remote database: allow realistic latency
  timeout: 150_000,
  expect: { timeout: 30_000 },
  fullyParallel: false,
  workers: 1, // tests share one seeded database and act on the same claims in order
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5180',
    channel: 'chrome',
    headless: true,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure'
  },
  webServer: {
    command: 'npx vite --config e2e/vite.e2e.config.js',
    url: 'http://localhost:5180',
    reuseExistingServer: true,
    timeout: 120_000,
    // Relative API base so requests go through the e2e proxy, never to a URL from .env
    env: { VITE_API_URL: '/api/v1', VITE_API_BASE_URL: '/api/v1' }
  }
});
