import { defineConfig } from '@playwright/test';

// Android-first checks: the six phone widths from the brief, each as a touch phone running Chrome on Android.
// Needs the site (npm run dev) and the API running; scripts/e2e.ps1 starts nothing and only runs the tests.
const ANDROID_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const widths = [320, 360, 375, 390, 412, 432];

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
  projects: widths.map((w) => ({
    name: `android-${w}`,
    use: {
      browserName: 'chromium' as const,
      // Microsoft Edge that comes with Windows (same Chromium engine as Chrome on Android); no browser download needed
      channel: process.env.E2E_CHANNEL ?? 'msedge',
      viewport: { width: w, height: 780 },
      deviceScaleFactor: 2.625,
      isMobile: true,
      hasTouch: true,
      userAgent: ANDROID_UA,
    },
  })),
});
