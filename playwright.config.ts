import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  // Each test has its own browser storage, so all tests can run side by side
  fullyParallel: true,
  workers: process.env.CI ? 2 : 6,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  timeout: 30_000,
  expect: {
    timeout: 8_000,
  },
  use: {
    baseURL: 'http://localhost:4173/bvm-liga/',
    acceptDownloads: true,
    // A trace slows down each test by a third. For a local failure: `npx playwright test --trace on`
    trace: 'on-first-retry',
    // The phone of a player, also when GitHub runs the tests in another time zone
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
    // A service worker would answer some requests from its own storage
    serviceWorkers: 'block',
  },
  projects: [
    {
      name: 'desktop-chromium',
      use: {
        browserName: 'chromium',
        viewport: { width: 1280, height: 860 },
      },
    },
    {
      name: 'mobile-chromium',
      use: {
        browserName: 'chromium',
        viewport: { width: 375, height: 812 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 2,
      },
    },
  ],
  webServer: {
    command: 'npx vite preview --base=/bvm-liga/ --port 4173 --strictPort',
    url: 'http://localhost:4173/bvm-liga/',
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
