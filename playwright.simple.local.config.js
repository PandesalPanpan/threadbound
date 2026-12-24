import { defineConfig } from '@playwright/test';

// Lets separate worktrees run browser tests without sharing a port.
const portOffset = Number(process.env.THREADBOUND_E2E_PORT_OFFSET || 0);

export default defineConfig({
  testDir: './test/e2e',
  testMatch: ['**/simple-loop.local.spec.js', '**/derived-stats.local.spec.js', '**/rich-chat-card.local.spec.js', '**/battle-details.local.spec.js', '**/hunt-cooldown.local.spec.js', '**/presentation-v2-foundation.local.spec.js', '**/presentation-v2-stream.local.spec.js', '**/presentation-v2-desktop.local.spec.js', '**/presentation-v2-dungeon.local.spec.js', '**/presentation-v2-codex.local.spec.js', '**/presentation-v2-codex-desktop.local.spec.js', '**/presentation-v2-codex-state.local.spec.js'],
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never', outputFolder: 'playwright-report-simple-local' }]] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${3006 + portOffset}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'node src/server.js',
    url: `http://127.0.0.1:${3006 + portOffset}/health`,
    reuseExistingServer: false,
    env: {
      ...process.env,
      NODE_ENV: 'test',
      PORT: String(3006 + portOffset),
      SESSION_SECRET: 'threadbound-simple-local-e2e-session-secret',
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
