import { defineConfig, devices } from '@playwright/test';
import { zone } from './fitplate.js';

export default defineConfig({
  testDir: 'tests',
  outputDir: '.made/results',
  globalSetup: './build.js',
  fullyParallel: true,
  workers: 6, // each test runs its own server and phone, so more would only slow each other down
  forbidOnly: true,
  timeout: 30_000,
  expect: { timeout: 6_000 },
  reporter: [['list']],
  use: { timezoneId: zone, locale: 'en-GB', screenshot: 'only-on-failure', trace: 'retain-on-failure', actionTimeout: 6_000 },
  projects: [
    { name: 'android', use: { ...devices['Pixel 7'] } },
    // The same engine as Safari. Taking a screenshot adds a stylesheet to the page there, which the app's rules block, so the pictures are only in the trace.
    { name: 'iphone', use: { ...devices['iPhone 15'], screenshot: 'off' } }
  ]
});
