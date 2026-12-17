import { expect, test, type Page } from '@playwright/test';

// The required end-to-end workflow, as a new isolated test shop, through the real screens on a phone
// (one width is enough here; mobile.spec.ts covers all widths). It creates its own records only.
test.use({ storageState: { cookies: [], origins: [] } });

const api = async (page: Page, method: string, path: string, body?: unknown, token?: string) => {
  const t = token ?? (await page.evaluate(() => JSON.parse(localStorage.getItem('ai-erp-auth') ?? '{}').state?.token as string));
  const r = await page.request.fetch(`/api/v1${path}`, { method, headers: t ? { Authorization: `Bearer ${t}` } : {}, ...(body ? { data: body } : {}) });
  return { status: r.status(), body: r.status() === 204 ? null : await r.json().catch(() => null) };
};

test('register → OTP → import → stock → customer → udhaar bill → persistence → isolation', async ({ page }, info) => {
  test.skip(info.project.name !== 'android-360', 'runs once');
  test.setTimeout(180_000);
  const mobile = `9${String(Date.now()).slice(-9)}`;

  // 1–4: register a new shop; the development OTP fills itself in and verifies
  await page.goto('/login');
  await page.getByRole('button', { name: 'Create My Business Account' }).tap();
  await page.getByLabel('Your name').fill('E2E Tester');
  await page.getByLabel('Mobile number').fill(mobile);
  await page.getByRole('button', { name: 'Next →' }).tap();
  await page.getByLabel('Shop name').fill(`E2E Test Shop ${mobile.slice(-4)}`);
  await page.getByRole('button', { name: 'Kirana / Grocery' }).tap();
  await page.getByLabel('Shop address').fill('Test Road, Pune 411001');
  await page.getByRole('button', { name: 'Next →' }).tap();
  await page.getByLabel('Create a password').fill('e2e chai test ledger');
  await page.getByLabel('Type it again').fill('e2e chai test ledger');
  await page.getByRole('button', { name: 'Create My Business Account' }).tap();
  await page.waitForURL('**/dashboard', { timeout: 30_000 });
  const me = await api(page, 'GET', '/auth/me');
  expect(me.body.user.mobile).toBe(mobile);
  expect((await api(page, 'GET', '/products')).body.total).toBe(0); // a new shop starts empty

  // 5–6: AI Sathi — without an AI key it says so honestly (nothing pretends to work)
  const ai = await api(page, 'GET', '/ai/status');
  if (!ai.body.connected) {
    const r = await api(page, 'POST', '/ai/messages', { text: 'Add a product called Rice 25kg at ₹1,200' });
    expect(r.body.messages.at(-1).cardType).toBe('ai_unavailable');
  }

  // product via the Excel/CSV import (works without an AI key): preview, confirm, import
  await page.goto('/ai-sathi/import');
  await page.locator('input[type=file]').first().setInputFiles({ name: 'products.csv', mimeType: 'text/csv',
    buffer: Buffer.from('Item Name,Selling Price,Purchase Price,Opening Stock,Unit\nE2E Rice 25kg,1200,1000,10,bag\n') });
  await page.getByRole('button', { name: 'Looks good → Continue' }).tap({ timeout: 30_000 });
  await page.getByRole('button', { name: /Confirm and Import/ }).tap();
  await expect(page.getByRole('button', { name: 'Undo import' })).toBeVisible({ timeout: 30_000 });
  let prods = (await api(page, 'GET', '/products?q=E2E')).body.items;
  expect(prods.map((p: { name: string; stockQty: number; sellingPrice: number }) => [p.name, p.stockQty, p.sellingPrice])).toEqual([['E2E Rice 25 kg', 10, 120000]]);
  const productId = prods[0].id as string;

  // 8–9: stock in through the Stock screen; the movement is recorded
  await page.goto('/inventory');
  await page.getByRole('button', { name: 'Stock In' }).first().tap();
  await page.getByPlaceholder('Type product name').fill('E2E Rice');
  await page.getByRole('dialog').getByRole('button', { name: /E2E Rice/ }).first().tap();
  await page.getByRole('dialog').getByRole('spinbutton').fill('5');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).tap();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  prods = (await api(page, 'GET', '/products?q=E2E')).body.items;
  expect(prods[0].stockQty).toBe(15);
  const mv = (await api(page, 'GET', `/stock/movements?productId=${productId}`)).body.items;
  expect(mv.some((m: { quantity: number }) => m.quantity === 5)).toBe(true);

  // 10–14: new customer and an udhaar bill from the Billing screen; the server works out the total
  await page.goto('/sales');
  await page.locator('main button').filter({ hasText: 'E2E Rice' }).first().tap();
  await page.locator('main button').filter({ hasText: 'E2E Rice' }).first().tap();
  await page.getByRole('button', { name: 'Change' }).tap();
  await page.getByRole('button', { name: '+ New customer' }).tap();
  await page.getByLabel('Name').fill('Rahul E2E');
  await page.getByRole('button', { name: 'Add customer' }).tap();
  await page.getByRole('button', { name: /Udhaar/ }).tap();
  await page.getByRole('button', { name: /Complete Sale/ }).tap();
  await page.waitForURL('**/sales/invoice?id=*', { timeout: 30_000 });
  await expect(page.locator('main')).toContainText('Sale saved');
  const saleId = new URL(page.url()).searchParams.get('id')!;
  const sale = (await api(page, 'GET', `/sales/${saleId}`)).body.sale;
  expect([sale.total, sale.amountPaid, sale.paymentStatus, sale.customer.name]).toEqual([240000, 0, 'unpaid', 'Rahul E2E']);
  expect((await api(page, 'GET', '/products?q=E2E')).body.items[0].stockQty).toBe(13);
  const cust = (await api(page, 'GET', '/customers?q=Rahul')).body.items[0];
  expect(cust.outstanding).toBe(240000);

  // 15–18: the dashboard shows the same numbers after a full reload
  await page.goto('/dashboard');
  await page.reload();
  await expect(page.locator('main')).toContainText('₹2,400');
  const dash = (await api(page, 'GET', '/dashboard')).body;
  expect(dash.kpis.find((k: { key: string }) => k.key === 'today').value).toBe(240000);
  expect(dash.kpis.find((k: { key: string }) => k.key === 'receivables').value).toBe(240000);

  // 19–20: no token → 401; another shop can't see these records
  expect((await api(page, 'GET', '/products', undefined, 'not-a-token')).status).toBe(401);
  const other = await page.request.post('/api/v1/auth/login', { data: { mobile: process.env.E2E_MOBILE, password: process.env.E2E_PASSWORD } });
  const ot = (await other.json()).token as string;
  expect((await api(page, 'GET', `/sales/${saleId}`, undefined, ot)).status).toBe(404);
  expect((await api(page, 'GET', `/products/${productId}`, undefined, ot)).status).toBe(404);
  expect((await api(page, 'GET', '/customers?q=Rahul E2E', undefined, ot)).body.total).toBe(0);

  // logging out ends the session on the server
  const token = await page.evaluate(() => JSON.parse(localStorage.getItem('ai-erp-auth') ?? '{}').state?.token as string);
  await page.getByRole('button', { name: 'Open menu' }).tap();
  await page.getByRole('button', { name: 'Log out' }).tap();
  await page.waitForURL('**/login');
  expect((await api(page, 'GET', '/products', undefined, token)).status).toBe(401);
});
