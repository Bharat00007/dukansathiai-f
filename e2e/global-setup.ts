import { chromium, type FullConfig } from '@playwright/test';
import { mkdirSync } from 'node:fs';

/** Logs in once through the real login screen and saves the session for every test. */
export default async function globalSetup(config: FullConfig) {
  const mobile = process.env.E2E_MOBILE;
  const password = process.env.E2E_PASSWORD;
  if (!mobile || !password) throw new Error('Set E2E_MOBILE and E2E_PASSWORD (scripts/e2e.ps1 reads them from dev-test-account.txt).');
  const baseURL = config.projects[0]?.use.baseURL ?? 'http://localhost:5173';
  mkdirSync('e2e/.auth', { recursive: true });
  const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL ?? 'msedge' });
  const page = await browser.newPage({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true });
  await page.goto(`${baseURL}/login`);
  await page.getByLabel('Mobile number').fill(mobile);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.waitForURL('**/dashboard', { timeout: 30_000 });
  await page.context().storageState({ path: 'e2e/.auth/state.json' });
  await browser.close();
}
