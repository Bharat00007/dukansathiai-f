import { expect, test, type Locator, type Page } from '@playwright/test';

// Every screen of the app, checked at each phone width (see playwright.config.ts). Read-only: nothing is saved.
const SCREENS: [string, RegExp][] = [
  ['/dashboard', /Your business at a glance/],
  ['/sales', /Bill/],
  ['/sales/invoice', /Bill/],
  ['/inventory', /What's in my shop/],
  ['/accounting/ledger', /Every rupee/],
  ['/accounting/profit-loss', /Did my shop make money/],
  ['/bank-cash', /Cash & Bank/],
  ['/gst', /GST/],
  ['/gst/new-bill', /New GST Bill/],
  ['/reports', /How is my business doing/],
  ['/business-profile', /Business/],
  ['/ai-sathi', /AI Sathi/],
  ['/ai-sathi/import', /Import/],
  ['/ai-sathi/stock-advice', /What to order/],
  ['/ai-sathi/scan-bill', /bill/i],
  ['/ai-sathi/documents', /Your documents/],
];

/** Taps on touch devices, clicks with the mouse on laptops and desktops. */
const press = (l: Locator) => (test.info().project.use.hasTouch ? l.tap() : l.click());
const width = (page: Page) => page.viewportSize()!.width;

async function settle(page: Page) {
  await page.waitForLoadState('networkidle');
  // loading skeletons (aria-busy); other status notes, such as a chat's "✓ Done" lines, are content
  await expect(page.locator('[role=status][aria-busy=true]')).toHaveCount(0, { timeout: 20_000 });
}

/** The page must fit the screen: nothing sticks out sideways (inner strips that scroll on purpose are allowed). */
async function horizontalOverflow(page: Page) {
  return page.evaluate(() => {
    const W = document.documentElement.clientWidth;
    const out: string[] = [];
    if (document.documentElement.scrollWidth > W + 1) out.push(`page is ${document.documentElement.scrollWidth}px wide`);
    for (const el of document.querySelectorAll<HTMLElement>('#root *')) {
      const r = el.getBoundingClientRect();
      if (!r.width || (r.right <= W + 1 && r.left >= -1) || getComputedStyle(el).visibility === 'hidden') continue;
      let p = el.parentElement, clipped = false;
      while (p) { const cs = getComputedStyle(p); if (/(auto|scroll|hidden|clip)/.test(cs.overflowX) || cs.visibility === 'hidden') { clipped = true; break; } p = p.parentElement; }
      if (!clipped) out.push(`${el.tagName.toLowerCase()}.${el.className} right=${Math.round(r.right)}`);
    }
    return out.slice(0, 5);
  });
}

/** Touch screens: buttons and inputs a thumb has to hit are at least 40px tall (44–48px is the aim).
 *  Laptops and desktops (mouse): at least 24px, the WCAG 2.2 minimum target size.
 *  Links inside a sentence (an answer's [1] source markers, data-inline-target) are WCAG's inline exception. */
async function smallTargets(page: Page) {
  const min = test.info().project.use.hasTouch ? 40 : 24;
  return page.evaluate((min) =>
    [...document.querySelectorAll<HTMLElement>('#root button, #root input:not([type=checkbox]):not([type=radio]):not([type=file]), #root select')]
      .filter((el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && cs.visibility !== 'hidden' && r.height < min && !el.closest('label') && !el.hasAttribute('data-inline-target'); })
      .map((el) => `${(el.innerText || el.getAttribute('aria-label') || el.tagName).trim().slice(0, 24)} (${Math.round(el.getBoundingClientRect().height)}px)`)
      .slice(0, 5), min);
}

for (const [path, heading] of SCREENS) {
  test(`${path} fits the screen and loads real data`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('response', (r) => { if (r.url().includes('/api/') && r.status() >= 500) errors.push(`${r.status()} ${r.url()}`); });
    await page.goto(path);
    await settle(page);
    // AI Sathi screens live inside the AI layout's thread section; every other screen is a <main>
    await expect(page.locator('main, section[class*=thread]').first()).toContainText(heading);
    expect(await horizontalOverflow(page), 'sideways overflow').toEqual([]);
    expect(await smallTargets(page), 'targets under the minimum size (40px touch, 24px mouse)').toEqual([]);
    expect(errors, 'page errors / server errors').toEqual([]);
  });
}

test('menu opens as a drawer and the Android back button closes it', async ({ page }) => {
  test.skip(width(page) >= 900, 'the menu is a drawer below 900px; wider screens show it beside the page');
  await page.goto('/dashboard');
  await settle(page);
  const open = page.getByRole('button', { name: 'Open menu' });
  await expect(open).toBeVisible();
  await press(open);
  const menu = page.locator('#main-menu');
  await expect(menu.getByRole('link', { name: 'Stock / Inventory' })).toBeVisible();
  await page.goBack();
  await expect(open).toHaveAttribute('aria-expanded', 'false');
  await expect(page).toHaveURL(/\/dashboard$/);
  await press(open);
  await press(menu.getByRole('link', { name: 'Stock / Inventory' }));
  await expect(page).toHaveURL(/\/inventory/);
  await expect(open).toHaveAttribute('aria-expanded', 'false');
});

test('billing: tap a product, the bill bar shows the total, nothing is saved', async ({ page }) => {
  test.skip(width(page) >= 900, 'the "View bill" bar exists only where the bill sits below the products');
  await page.goto('/sales');
  await settle(page);
  const tile = page.locator('main button').filter({ hasText: '₹' }).first();
  await press(tile);
  const bar = page.getByRole('button', { name: /View bill/ });
  await expect(bar).toBeVisible();
  await expect(bar).toContainText('1 item');
  await press(bar);
  await expect(page.getByRole('heading', { name: 'Bill', exact: true })).toBeInViewport();
  await expect(page.getByRole('button', { name: /Complete Sale/ })).toBeEnabled();
});

test('tables turn into labelled cards on phones', async ({ page }) => {
  test.skip(width(page) > 640, 'tables become cards at 640px and below');
  await page.goto('/accounting/ledger');
  await settle(page);
  const cell = page.locator('main table tbody td[data-label="Details"]').first();
  if (await cell.count()) {
    await expect(page.locator('main table thead')).toHaveCSS('position', 'absolute');
    await expect(cell).toHaveCSS('display', 'flex');
  }
});

test('dialogs fit the screen and close with back', async ({ page }) => {
  await page.goto('/accounting/ledger');
  await settle(page);
  await press(page.getByRole('button', { name: /Money received/ }));
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  const box = await dialog.boundingBox();
  const vp = page.viewportSize()!;
  expect(Math.round((box?.x ?? 0) + (box?.width ?? 0))).toBeLessThanOrEqual(vp.width + 1);
  await page.goBack();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/\/accounting\/ledger/);
});

test.describe('password fields (signed out; nothing is submitted)', () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  test('show/hide, strength meter, policy message and mismatch warning', async ({ page }) => {
    await page.goto('/login');
    const pw = page.getByLabel('Password', { exact: true });
    await pw.fill('my secret words');
    await expect(pw).toHaveAttribute('type', 'password');
    await press(page.getByRole('button', { name: 'Show password' }));
    await expect(pw).toHaveAttribute('type', 'text');
    await press(page.getByRole('button', { name: 'Hide password' }));
    await expect(pw).toHaveAttribute('type', 'password');

    await press(page.getByRole('button', { name: 'Create My Business Account' }));
    await page.getByLabel('Your name').fill('Asha Verma');
    await page.getByLabel('Mobile number').fill('9800012345');
    await press(page.getByRole('button', { name: 'Next →' }));
    await page.getByLabel('Shop name').fill('Verma Kirana');
    await press(page.getByRole('button', { name: 'Kirana / Grocery' }));
    await page.getByLabel('Shop address').fill('Test Road, Pune');
    await press(page.getByRole('button', { name: 'Next →' }));
    const create = page.getByLabel('Create a password');
    await create.fill('password1234');
    await expect(page.getByText('Strength: Weak')).toBeVisible();
    await expect(page.getByText(/too common or easy to guess/)).toBeVisible();
    await create.fill('verma9800012345');
    await expect(page.getByText(/mobile number, name or shop name/)).toBeVisible();
    await create.fill('Green-Chai@7pm!');
    await expect(page.getByText(/Strength: (Strong|Very strong)/)).toBeVisible();
    await page.getByLabel('Type it again').fill('Green-Chai@8pm!');
    await expect(page.getByText(/don’t match yet/)).toBeVisible();
    // a weak password is refused before anything is sent
    await create.fill('short');
    await press(page.getByRole('button', { name: 'Create My Business Account' }));
    await expect(page.getByText(/at least 12 characters/).first()).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });
});
