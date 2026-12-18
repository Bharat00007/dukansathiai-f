import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

// Reading a supplier bill with the REAL NVIDIA models, as a new test shop: a phone photo added in AI Sathi's
// message box is read, checked on the scan page and saved; a PDF shows what needs checking. Made-up bills only.
test.use({ storageState: { cookies: [], origins: [] } });
const fixture = (n: string) => fileURLToPath(new URL(`./fixtures/${n}`, import.meta.url));

test('a photo of a bill becomes stock after Confirm; a PDF bill points out what to check', async ({ page }, info) => {
  test.skip(!['android-360', 'desktop-1280'].includes(info.project.name), 'one phone, one desktop');
  test.setTimeout(420_000);
  const press = (name: string | RegExp, p: Page = page) => { const b = p.getByRole('button', { name }).first(); return info.project.use.hasTouch ? b.tap() : b.click(); };
  const mobile = `9${String(Date.now()).slice(-9)}`;
  await page.goto('/login');
  await press('Create My Business Account');
  await page.getByLabel('Your name').fill('Bill Tester');
  await page.getByLabel('Mobile number').fill(mobile);
  await press('Next →');
  await page.getByLabel('Shop name').fill(`E2E Bill Shop ${mobile.slice(-4)}`);
  await press('Kirana / Grocery');
  await page.getByLabel('Shop address').fill('Test Road, Pune 411001');
  await press('Next →');
  await page.getByLabel('Create a password').fill('E2e-Chai!Ledger27');
  await page.getByLabel('Type it again').fill('E2e-Chai!Ledger27');
  await press('Create My Business Account');
  await page.waitForURL('**/dashboard', { timeout: 30_000 });
  const noSideways = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);

  // the photo goes in through AI Sathi's message box
  await page.goto('/ai-sathi');
  await page.locator('form', { has: page.getByRole('button', { name: 'Send' }) }).locator('input[type=file]').setInputFiles(fixture('bill-photo-sideways.jpg'));
  await page.waitForURL('**/ai-sathi/scan-bill');
  await expect(page.getByText(/AI Sathi is reading the bill/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Check the details' })).toBeVisible({ timeout: 150_000 });
  await expect(page.getByText('SHREE GANESH TRADERS')).toBeVisible();
  await expect(page.getByLabel('Bill number')).toHaveValue('SGT/2026/0417');
  await expect(page.getByLabel(/^Quantity of/)).toHaveCount(4);
  await expect(page.getByLabel(/^Quantity of Tata Salt/)).toHaveValue('20');
  await expect(page.getByLabel(/^Rate of Fortune/)).toHaveValue('132.00');
  await expect(page.getByText(/05 Dec 2026|5 Dec 2026/)).toBeVisible();
  await noSideways();
  await page.screenshot({ path: `test-results/scan-photo-${page.viewportSize()!.width}.png`, fullPage: true });
  await page.getByLabel(/^Quantity of Tata Salt/).fill('18'); // corrected by hand
  await press('Confirm & Save Purchase');
  await expect(page.getByRole('heading', { name: 'Purchase saved!' })).toBeVisible({ timeout: 30_000 });
  const token = await page.evaluate(() => JSON.parse(localStorage.getItem('ai-erp-auth') ?? '{}').state?.token as string);
  const get = async (p: string) => (await page.request.get(`/api/v1${p}`, { headers: { Authorization: `Bearer ${token}` } })).json();
  const items = (await get('/products?limit=20')).items as { name: string; stockQty: number }[];
  expect(items.find((p) => /Tata Salt/.test(p.name))?.stockQty).toBe(18);
  expect(items).toHaveLength(4);
  const [bought] = (await get('/purchases')).items as { purchasedAt: string; supplierBillNo: string }[];
  expect([bought!.supplierBillNo, new Date(new Date(bought!.purchasedAt).getTime() + 5.5 * 3600_000).toISOString().slice(0, 10)]).toEqual(['SGT/2026/0417', '2026-12-05']);

  // a PDF: the discount is applied, and what needs checking is said
  await press('Scan another bill');
  await page.locator('input[type=file][accept*="pdf"]').setInputFiles(fixture('bill-digital.pdf'));
  await expect(page.getByRole('heading', { name: 'Check the details' })).toBeVisible({ timeout: 150_000 });
  await expect(page.getByLabel(/^Rate of Amul Butter/)).toHaveValue('45.00');
  await expect(page.getByRole('note').filter({ hasText: 'The bill says ₹4,803' })).toBeVisible();
  await expect(page.getByText(/12% GST/)).toBeVisible();
  await expect(page.getByText('Please check the 2 marked in orange.', { exact: false })).toBeVisible();
  await noSideways();
  await page.screenshot({ path: `test-results/scan-pdf-${page.viewportSize()!.width}.png`, fullPage: true });
});
