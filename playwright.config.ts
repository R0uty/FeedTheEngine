import { defineConfig, devices } from '@playwright/test';

/** Ignored by everything that looks at the sources. */
const DEV_FOLDER = 'node_modules/.development-build';
const DEV_BUILD = `npx vite build --mode development --outDir ${DEV_FOLDER} --emptyOutDir`;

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
  webServer: [
    {
      command: 'npm run build && npm run preview -- --port 4173 --strictPort',
      url: 'http://localhost:4173',
      reuseExistingServer: false,
    },
    // In a build for development, the landing screen shows the tests what is behind it. Vite allows one such server for a
    // project, so that nobody starts the same one twice. This one shows another folder.
    {
      command: `${DEV_BUILD} && npm run preview -- --outDir ${DEV_FOLDER} --port 4174 --strictPort --bypass-lock`,
      url: 'http://localhost:4174',
      env: { NODE_ENV: 'development' },
      reuseExistingServer: false,
    },
  ],
});
