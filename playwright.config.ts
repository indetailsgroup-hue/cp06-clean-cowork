import { config as loadEnv } from 'dotenv';
import { defineConfig } from '@playwright/test';

loadEnv();

// Keep Playwright aligned with the default Vite dev port from package.json.
const baseURL = process.env.PLAYWRIGHT_BASE_URL?.trim() || 'http://127.0.0.1:3003';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: [
    ['list'],
    ['html', { open: 'never' }],
  ],
  timeout: 5 * 60 * 1000,
  expect: {
    timeout: 60 * 1000,
  },
  outputDir: 'test-results/playwright',
  use: {
    baseURL,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        browserName: 'chromium',
      },
    },
  ],
  webServer: {
    command: process.env.CI ? 'npm run dev -- --force' : 'npm run dev',
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 2 * 60 * 1000,
  },
});
