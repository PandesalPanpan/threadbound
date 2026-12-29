import { defineConfig } from '@playwright/test';

// Lets separate worktrees run browser tests without sharing a port.
const portOffset = Number(process.env.THREADBOUND_E2E_PORT_OFFSET || 0);

export default defineConfig({
  testDir: './test/e2e',
  testMatch: ['**/react-*.local.spec.js', '**/arena-combat-prototype.spec.js'],
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never', outputFolder: 'playwright-report-react-local' }]] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${3007 + portOffset}`,
    // The specs answer some requests themselves. The installed app has its own spec, which turns this back on.
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'node src/server.js',
    url: `http://127.0.0.1:${3007 + portOffset}/health`,
    reuseExistingServer: false,
    env: {
      ...process.env,
      NODE_ENV: 'test',
      PORT: String(3007 + portOffset),
      SESSION_SECRET: 'threadbound-react-local-e2e-session-secret',
      THREADBOUND_DB_PATH: ':memory:',
      THREADBOUND_AUTH_MODE: 'local',
      THREADBOUND_HUNT_COOLDOWN_SECONDS: '0',
      THREADBOUND_LEGACY_GAME: '0',
      THREADBOUND_LEGACY_CODEX: '0',
      THREADED_BASE_URL: '',
      THREADED_CLIENT_ID: '',
      THREADED_REDIRECT_URI: '',
    },
  },
});
