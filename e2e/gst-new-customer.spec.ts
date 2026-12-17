import { expect, test, type Page } from '@playwright/test';

// Regression: on New GST Bill, the "+ New customer" form lost focus while the user typed.
// The page re-rendered every 250 ms (useDebounced got a fresh object each render), and each re-render gave
// the dialog a new onClose, which re-ran its open-time effect and moved focus to the dialog's first button.
// Typing is done one key at a time with pauses longer than 250 ms, so the old bug fails these tests.

const api = async (page: Page, method: string, path: string, body?: unknown) => {
  const t = await page.evaluate(() => JSON.parse(localStorage.getItem('ai-erp-auth') ?? '{}').state?.token as string);
  const r = await page.request.fetch(`/api/v1${path}`, { method, headers: { Authorization: `Bearer ${t}` }, ...(body ? { data: body } : {}) });
  return { status: r.status(), body: r.status() === 204 ? null : await r.json().catch(() => null), bytes: await r.body() };
};

/** Types like a person: one key at a time, and checks the box still has focus between keys and after a pause. */
async function typeSlowly(page: Page, label: string, text: string) {
  const box = page.getByRole('dialog').getByLabel(label);
  await box.click();
  for (const ch of text) {
    await page.keyboard.type(ch);
    await page.waitForTimeout(80);
    await expect(box).toBeFocused();
  }
  await page.waitForTimeout(700); // several of the old 250 ms re-renders
  await expect(box).toBeFocused();
  await expect(box).toHaveValue(text);
}

test('phone: the New customer form on New GST Bill keeps focus while typing', async ({ page }) => {
  test.skip(!test.info().project.use.hasTouch, 'phone/tablet (touch) test');
  // reads only: uses the shared test account, saves nothing
  await page.goto('/gst/new-bill');
  await page.getByRole('button', { name: /Choose customer/ }).tap();
  await page.getByRole('button', { name: '+ New customer' }).tap();
  await typeSlowly(page, 'Name', 'Sunita Stores');
  await typeSlowly(page, 'Mobile (optional)', '9123456780');
  await typeSlowly(page, 'GSTIN (optional, for business customers)', '27AAAAA0000A1Z2');
  await typeSlowly(page, 'Address (optional)', 'Market Yard');
  await expect(page.getByRole('dialog').getByLabel('Name', { exact: true })).toHaveValue('Sunita Stores'); // the first box kept its text
  await page.getByRole('dialog').getByRole('button', { name: 'Back' }).tap();
  await expect(page.getByRole('button', { name: '+ New customer' })).toBeVisible();
});

test.describe('desktop', () => {
  test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false, userAgent: undefined });

  test('new customer → GST bill, as a new test shop', async ({ page }, info) => {
    test.skip(info.project.name !== 'android-360', 'runs once');
    test.setTimeout(180_000);
    const mobile = `8${String(Date.now()).slice(-9)}`;

    // a new shop of its own, registered through the real screens
    await page.goto('/login');
    await page.getByRole('button', { name: 'Create My Business Account' }).click();
    await page.getByLabel('Your name').fill('GST E2E Tester');
    await page.getByLabel('Mobile number').fill(mobile);
    await page.getByRole('button', { name: 'Next →' }).click();
    await page.getByLabel('Shop name').fill(`GST E2E Shop ${mobile.slice(-4)}`);
    await page.getByRole('button', { name: 'Kirana / Grocery' }).click();
    await page.getByLabel('Shop address').fill('Test Road, Pune 411001');
    await page.getByRole('button', { name: 'Next →' }).click();
    await page.getByLabel('Create a password').fill('E2e-Chai!Ledger27');
    await page.getByLabel('Type it again').fill('E2e-Chai!Ledger27');
    await page.getByRole('button', { name: 'Create My Business Account' }).click();
    await page.waitForURL('**/dashboard', { timeout: 30_000 });
    expect((await api(page, 'PATCH', '/business', { gstin: '27AAAAA0000A1Z2', gstRegistered: true })).status).toBe(200);
    const prod = await api(page, 'POST', '/products', { name: 'GST E2E Soap', sellingPrice: 10000, gstRate: 18, hsn: '3401', openingStock: 10 });
    expect(prod.status).toBe(201);
    expect((await api(page, 'GET', '/customers')).body.total).toBe(0); // no customers yet, as in the report

    // New GST Bill → New customer: type every field one key at a time, then save
    await page.goto('/gst/new-bill');
    await page.getByRole('button', { name: /Choose customer/ }).click();
    await page.getByRole('button', { name: '+ New customer' }).click();
    await typeSlowly(page, 'Name', 'Meena Traders');
    await typeSlowly(page, 'Mobile (optional)', '9988776655');
    const dlg = page.getByRole('dialog');
    // a wrong GSTIN is refused by the server, and nothing typed is lost
    await typeSlowly(page, 'GSTIN (optional, for business customers)', '27AAAAA0000A1Z9');
    await typeSlowly(page, 'Address (optional)', '12 Market Yard');
    await typeSlowly(page, 'City', 'Pune');
    await typeSlowly(page, 'Pincode', '411037');
    await dlg.getByRole('button', { name: 'Add customer' }).click();
    await expect(dlg).toContainText('This GSTIN is not valid');
    await expect(dlg.getByLabel('Name', { exact: true })).toHaveValue('Meena Traders');
    await expect(dlg.getByLabel('City')).toHaveValue('Pune');
    expect((await api(page, 'GET', '/customers')).body.total).toBe(0);
    const gst = dlg.getByLabel('GSTIN (optional, for business customers)');
    await gst.fill('');
    await typeSlowly(page, 'GSTIN (optional, for business customers)', '27aaaaa0000a1z2'); // lower case is fine
    await dlg.getByLabel('State').selectOption('Maharashtra');
    await expect(dlg.getByLabel('Name', { exact: true })).toHaveValue('Meena Traders');
    await dlg.getByRole('button', { name: 'Add customer' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Meena Traders · 27AAAAA0000A1Z2' })).toBeVisible();

    // saved on the server, and listed in the picker; walk-in and back works
    const custs = (await api(page, 'GET', '/customers?q=Meena')).body.items;
    expect(custs.map((c: { name: string; mobile: string; gstin: string }) => [c.name, c.mobile, c.gstin])).toEqual([['Meena Traders', '9988776655', '27AAAAA0000A1Z2']]);
    expect(custs[0].address).toEqual({ line: '12 Market Yard', city: 'Pune', state: 'Maharashtra', pincode: '411037' });
    const customerId = custs[0].id as string;
    await page.getByRole('button', { name: /^Meena Traders/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: /Walk-in customer/ }).click();
    await expect(page.getByRole('button', { name: /Choose customer/ })).toBeVisible();
    await page.getByRole('button', { name: /Choose customer/ }).click();
    await page.getByRole('dialog').getByPlaceholder('Search name or mobile').fill('Meena');
    await page.getByRole('dialog').getByRole('button', { name: /Meena Traders/ }).click();
    await expect(page.getByRole('button', { name: 'Meena Traders · 27AAAAA0000A1Z2' })).toBeVisible();

    // two of the item, then save the GST bill
    await page.getByPlaceholder('Type product name').fill('GST E2E');
    await page.getByRole('button', { name: /GST E2E Soap/ }).click();
    await page.getByLabel('Quantity').fill('2');
    const save = page.getByRole('button', { name: 'Save GST Bill' });
    await expect(save).toBeEnabled();
    const totalRow = page.locator('aside').getByText('Total', { exact: true }).locator('xpath=..');
    await expect(totalRow).toHaveText(/₹[1-9]/); // the server's quote has come back
    const shownTotal = await totalRow.innerText();
    await save.click();
    await page.waitForURL('**/sales/invoice?id=*', { timeout: 30_000 });

    // the bill is a GST bill for that customer, and its numbers add up
    const saleId = new URL(page.url()).searchParams.get('id')!;
    const sale = (await api(page, 'GET', `/sales/${saleId}`)).body.sale;
    expect([sale.kind, sale.customerId, sale.customer.name, sale.customer.gstin]).toEqual(['gst', customerId, 'Meena Traders', '27AAAAA0000A1Z2']);
    expect(sale.customer.address).toContain('12 Market Yard');
    await expect(page.locator('main')).toContainText('GSTIN 27AAAAA0000A1Z2');
    expect(sale.items[0].quantity).toBe(2);
    expect(sale.taxable).toBeGreaterThan(0);
    // 18% within the state: the tax is split into CGST + SGST, the odd paisa going to SGST
    const tax = sale.tax.cgst + sale.tax.sgst;
    expect(Math.abs(tax - Math.round(sale.taxable * 0.18))).toBeLessThanOrEqual(1);
    expect(sale.tax.sgst - sale.tax.cgst).toBeGreaterThanOrEqual(0);
    expect(sale.tax.sgst - sale.tax.cgst).toBeLessThanOrEqual(1);
    expect(sale.tax.igst ?? 0).toBe(0);
    expect(sale.taxable + tax + (sale.roundOff ?? 0)).toBe(sale.total);
    expect(shownTotal.replace(/\D/g, '')).toBe(String(Math.round(sale.total / 100)));

    // the PDF bill names the customer
    const pdf = await api(page, 'GET', `/sales/${saleId}/pdf`);
    expect(pdf.status).toBe(200);
    expect(pdf.bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    expect(pdf.bytes.toString('latin1')).toContain('Meena Traders');
    expect(pdf.bytes.toString('latin1')).toContain('GSTIN: 27AAAAA0000A1Z2');
  });
});
