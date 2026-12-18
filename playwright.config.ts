import { defineConfig } from '@playwright/test';

// Android-first checks: the six phone widths from the brief, each as a touch phone running Chrome on Android,
// then tablets (600 and 768, touch) and laptop/desktop widths (1024, 1280, 1440; mouse).
// Needs the site (npm run dev) and the API running; scripts/e2e.ps1 starts nothing and only runs the tests.
const ANDROID_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const widths = [320, 360, 375, 390, 412, 432];
const IPAD_UA = 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const channel = process.env.E2E_CHANNEL ?? 'msedge';

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 2,
  retries: 0,
  reporter: [['list'], ['html', { outputFolder: 'e2e-report', open: 'never' }]],
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    storageState: 'e2e/.auth/state.json',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    ...widths.map((w) => ({
      name: `android-${w}`,
      use: {
        browserName: 'chromium' as const,
        // Microsoft Edge that comes with Windows (same Chromium engine as Chrome on Android); no browser download needed
        channel,
        viewport: { width: w, height: 780 },
        deviceScaleFactor: 2.625,
        isMobile: true,
        hasTouch: true,
        userAgent: ANDROID_UA,
      },
    })),
    { name: 'tablet-600', use: { browserName: 'chromium' as const, channel, viewport: { width: 600, height: 960 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: ANDROID_UA } },
    { name: 'tablet-768', use: { browserName: 'chromium' as const, channel, viewport: { width: 768, height: 1024 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: IPAD_UA } },
    ...[[1024, 768], [1280, 800], [1440, 900]].map(([w, h]) => ({
      name: `desktop-${w}`,
      use: { browserName: 'chromium' as const, channel, viewport: { width: w!, height: h! } },
    })),
  ],
});
