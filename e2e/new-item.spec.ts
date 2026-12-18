import { expect, test, type Locator, type Page } from '@playwright/test';

// Stock page → "Add New Item": one product with its stock, typed by hand. At every width the form fits, explains
// mistakes and sends nothing invalid. Two widths really save a made-up item, then archive it again.
const press = (l: Locator) => (test.info().project.use.hasTouch ? l.tap() : l.click());
const open = async (page: Page) => { await page.goto('/inventory'); await press(page.getByRole('button', { name: 'Add New Item' })); return page.getByRole('dialog', { name: 'Add New Item' }); };
const fill = async (d: Locator, name: string) => {
  await d.getByLabel('Item name').fill(name);
  await d.getByLabel('Stock now').fill('12.5');
  await d.getByLabel('Unit').selectOption('kg');
  await d.getByLabel('Selling price').fill('49.50');
  await d.getByLabel('Purchase price').fill('40');
  await d.getByLabel('GST rate').selectOption('5');
  await d.getByLabel('Warn below').fill('3');
};

test('the form fits, explains mistakes and sends nothing invalid', async ({ page }) => {
  const sent: unknown[] = [];
  await page.route('**/api/v1/products', async (r) => {
    if (r.request().method() !== 'POST') return r.continue();
    sent.push(r.request().postDataJSON());
    await r.fulfill({ status: 409, json: { error: { code: 'product_exists', message: 'Test Item already exists.' } } });
  });
  const d = await open(page);
  const save = d.getByRole('button', { name: 'Save Item' });
  await press(save);
  for (const m of ['Enter the item name.', 'Enter how many.', 'Enter the selling price.', 'Choose the GST rate.']) await expect(d.getByText(m)).toBeVisible();
  await expect(d.getByLabel('Item name')).toBeFocused();
  await fill(d, 'Test Item');
  await d.getByLabel('Stock now').fill('-1');
  await d.getByLabel('Selling price').fill('0');
  await press(save);
  await expect(d.getByText('This cannot be negative.')).toBeVisible();
  await expect(d.getByText('Selling price must be more than ₹0.')).toBeVisible();
  expect(sent).toEqual([]);
  // nothing wider than the screen; the last button can be reached
  expect(await d.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}${test.info().project.name}.png` });
  // an item that exists already: the reason is shown and what was typed stays
  await fill(d, 'Test Item');
  await press(save);
  await expect(d.getByText('Test Item already exists.')).toBeVisible();
  await expect(d.getByText(/use Stock In/)).toBeVisible();
  await expect(d.getByLabel('Item name')).toHaveValue('Test Item');
  expect(sent).toEqual([{ name: 'Test Item', unit: 'kg', openingStock: 12.5, sellingPrice: 4950, purchasePrice: 4000, gstRate: 5, minStock: 3 }]);
});

test('a saved item appears in the list and the stock history', async ({ page }, info) => {
  test.skip(!['android-360', 'desktop-1280'].includes(info.project.name), 'one phone, one desktop');
  const name = `E2E Item ${info.project.name} ${Date.now()}`;
  const d = await open(page);
  await fill(d, name);
  const saved = page.waitForResponse((r) => r.url().endsWith('/api/v1/products') && r.request().method() === 'POST');
  await press(d.getByRole('button', { name: 'Save Item' }));
  const res = await saved;
  expect(res.status()).toBe(201);
  const p = (await res.json()) as { id: string };
  try {
    await expect(page.getByText(`✓ ${name} added · 12.5 kg in stock.`)).toBeVisible();
    await expect(d).toHaveCount(0);
    await expect(page.getByText(`+12.5 ${name}`)).toBeVisible(); // today's stock movement
    await page.getByLabel('Find a product').fill(name);
    await expect(page.locator('section[aria-label="Products by stock"]').getByText('12.5 kg in stock')).toBeVisible();
  } finally {
    const auth = (await res.request().allHeaders()).authorization!;
    const r = await page.request.patch(new URL(`/api/v1/products/${p.id}`, res.url()).href, { headers: { authorization: auth }, data: { archived: true } });
    expect(r.ok()).toBe(true);
  }
});
