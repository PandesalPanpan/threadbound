import { defineConfig } from '@playwright/test';

// Lets separate worktrees run browser tests without sharing a port.
const portOffset = Number(process.env.THREADBOUND_E2E_PORT_OFFSET || 0);
const port = Number(process.env.THREADBOUND_E2E_PORT || 3101 + portOffset);
const threadedPort = 4100 + portOffset;
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: './test/e2e',
  // The player-facing contract is intentionally small now. Tactical-era journeys remain
  // in the repository as migration coverage but no longer define the default product UI.
  testMatch: ['**/simple-loop.spec.js', '**/rarity-contract.spec.js', '**/inventory-rich-card.spec.js', '**/shop-rich-card.spec.js', '**/profile-rich-card.spec.js', '**/bank-rich-card.spec.js', '**/area-rich-card.spec.js', '**/guild-hall-rich-card.spec.js', '**/leaderboard-rich-card.spec.js', '**/duel.spec.js', '**/simulated-profile-rich-card.spec.js', '**/ordinary-adventure.spec.js', '**/quest-rich-card.spec.js', '**/gambling-rich-card.spec.js', '**/rich-card-visual-hierarchy.spec.js', '**/presentation-v2-core-cards.local.spec.js'],
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never', outputFolder: 'playwright-report-threaded' }]] : 'list',
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: [
    {
      command: 'node test/e2e/fake-threaded.js',
      url: `http://127.0.0.1:${threadedPort}/health`,
      reuseExistingServer: false,
      env: { ...process.env, FAKE_THREADED_PORT: String(threadedPort) },
    },
    {
      command: 'node src/server.js',
      url: `${baseURL}/health`,
      reuseExistingServer: false,
      env: {
        ...process.env,
        NODE_ENV: 'test',
        PORT: String(port),
        SESSION_SECRET: 'threadbound-e2e-session-secret',
        THREADBOUND_DB_PATH: ':memory:',
        THREADBOUND_AUTH_MODE: 'threaded',
        THREADBOUND_LEGACY_GAME: '1',
        THREADBOUND_LEGACY_CODEX: '1',
        // Rich-card fixtures intentionally grind setup Gold; the dedicated local
        // cooldown Playwright test runs against the real canonical duration.
        THREADBOUND_HUNT_COOLDOWN_SECONDS: '0',
        THREADED_BASE_URL: `http://127.0.0.1:${threadedPort}`,
        THREADED_CLIENT_ID: 'threadbound-e2e',
        THREADBOUND_HONEY: '1',
        THREADED_REDIRECT_URI: `${baseURL}/oauth/callback`,
      },
    },
  ],
});
