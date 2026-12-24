import { defineConfig } from '@playwright/test';

// Lets separate worktrees run browser tests without sharing a port.
const portOffset = Number(process.env.THREADBOUND_E2E_PORT_OFFSET || 0);

export default defineConfig({
  testDir: './test/e2e',
  testMatch: ['**/arc-workshop.spec.js', '**/arc-workshop-vnext.spec.js', '**/presentation-v2-workshop.local.spec.js', '**/presentation-v2-workshop-desktop.local.spec.js', '**/presentation-v2-workshop-errors.local.spec.js'],
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never', outputFolder: 'playwright-report-workshop' }]] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${3003 + portOffset}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'node src/server.js',
    url: `http://127.0.0.1:${3003 + portOffset}/health`,
    reuseExistingServer: false,
    env: {
      ...process.env,
      NODE_ENV: 'test',
      PORT: String(3003 + portOffset),
      SESSION_SECRET: 'threadbound-workshop-e2e-session-secret',
      THREADBOUND_DB_PATH: ':memory:',
      THREADBOUND_AUTH_MODE: 'local',
      THREADBOUND_LEGACY_GAME: '1',
      THREADBOUND_LEGACY_CODEX: '1',
      THREADED_BASE_URL: '',
      THREADED_CLIENT_ID: '',
      THREADED_REDIRECT_URI: '',
    },
  },
});
