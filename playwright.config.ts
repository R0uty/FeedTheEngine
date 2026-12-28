import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  // The whole game takes minutes: npm run test:playthrough.
  ...(process.env.SLOW ? {} : { grepInvert: /@slow/ }),
  testDir: 'tests/e2e',
  forbidOnly: true,
  fullyParallel: true,
  // These browsers draw without a graphics card, which takes most of the time.
  timeout: 60_000,
  workers: 4,
  use: { baseURL: 'http://localhost:4173' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  // Tests run against the production build.
  webServer: {
    command: 'npm run build && npm run preview -- --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: false,
  },
});
