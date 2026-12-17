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
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.waitForURL('**/dashboard', { timeout: 30_000 });
  await page.context().storageState({ path: 'e2e/.auth/state.json' });
  // The billing test taps a product: give the test shop one made-up product if it has none (test data only).
  const login = await page.request.post(`${baseURL}/api/v1/auth/login`, { data: { mobile, password } });
  const token = ((await login.json()) as { token?: string }).token;
  if (token) {
    const auth = { Authorization: `Bearer ${token}` };
    const list = (await (await page.request.get(`${baseURL}/api/v1/products?limit=1`, { headers: auth })).json()) as { items?: unknown[] };
    if (!list.items?.length) await page.request.post(`${baseURL}/api/v1/products`, { headers: auth, data: { name: 'E2E Test Biscuit', sellingPrice: 1000, purchasePrice: 800, gstRate: 5, openingStock: 50 } });
    // the voice test says "add ten packets of Tata Salt to my stock": the test shop needs that product (once)
    const salt = (await (await page.request.get(`${baseURL}/api/v1/products?q=Tata%20Salt&limit=1`, { headers: auth })).json()) as { items?: unknown[] };
    if (!salt.items?.length) await page.request.post(`${baseURL}/api/v1/products`, { headers: auth, data: { name: 'Tata Salt 1 kg', sellingPrice: 2800, purchasePrice: 2400, gstRate: 5, openingStock: 20, unit: 'pcs' } });
  }
  await browser.close();
}
