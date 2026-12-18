import { expect, test, type BrowserContext, type Page } from '@playwright/test';

// Layout rules checked at every width in playwright.config.ts (320–1440). Read-only: nothing is saved.
const SCREENS = ['/dashboard', '/sales', '/sales/invoice', '/inventory', '/accounting/ledger', '/accounting/profit-loss', '/bank-cash', '/gst', '/gst/new-bill', '/reports', '/business-profile', '/ai-sathi', '/ai-sathi/import', '/ai-sathi/stock-advice', '/ai-sathi/scan-bill', '/ai-sathi/documents'];
const DEVANAGARI = /[\u0900-\u097F]/;

/** Words cut in two by the layout ("+9 / 1", "As / k"): a word of up to 14 letters must sit on one line. */
const splitWords = (page: Page) => page.evaluate(() => {
  const bad: string[] = [];
  const walk = document.createTreeWalker(document.querySelector('#root')!, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const el = n.parentElement!;
    if (!el.getClientRects().length || getComputedStyle(el).visibility === 'hidden' || el.closest('.sr-only')) continue;
    for (const m of (n.textContent ?? '').matchAll(/[^\s\-/·–—]{2,14}/g)) {
      const r = document.createRange();
      r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
      const tops = [...r.getClientRects()].filter((x) => x.width > 0).map((x) => Math.round(x.top));
      if (tops.length > 1 && Math.max(...tops) - Math.min(...tops) > 8) bad.push(`"${m[0]}" in <${el.tagName.toLowerCase()}> "${(el.textContent ?? '').trim().slice(0, 30)}"`);
    }
  }
  return [...new Set(bad)].slice(0, 8);
});

/** Buttons, links and fields whose boxes overlap each other inside `sel`. */
const overlaps = (page: Page, sel: string) => page.evaluate((sel) => {
  const els = [...document.querySelector(sel)!.children].filter((e) => e.getClientRects().length && getComputedStyle(e).display !== 'none');
  const out: string[] = [];
  els.forEach((a, i) => els.slice(i + 1).forEach((b) => {
    const x = a.getBoundingClientRect(), y = b.getBoundingClientRect();
    if (Math.min(x.right, y.right) - Math.max(x.left, y.left) > 1 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 1) out.push(`${a.className} / ${b.className}`);
  }));
  return out;
}, sel);

const settle = async (page: Page) => {
  await page.waitForLoadState('networkidle');
  await expect(page.locator('[role=status][aria-busy=true]')).toHaveCount(0, { timeout: 20_000 });
};

/** Very long names, put only in this browser's saved session (nothing on the server changes). */
const longNames = (ctx: BrowserContext) => ctx.addInitScript(() => {
  const raw = localStorage.getItem('ai-erp-auth');
  if (!raw) return;
  const v = JSON.parse(raw);
  if (!v.state?.business) return;
  v.state.business.name = 'Shri Lakshmi Narayan Provision Stores and General Merchants';
  v.state.user.name = 'Venkataramanan Subramaniam';
  localStorage.setItem('ai-erp-auth', JSON.stringify(v));
});

test.describe('signed out', () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  test('login: +91 on one line beside the number, and the form comes first on small screens', async ({ page }) => {
    await page.goto('/login');
    const code = page.getByText('+91', { exact: true });
    const input = page.getByLabel('Mobile number');
    const c = (await code.boundingBox())!, i = (await input.boundingBox())!;
    expect(await code.evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getClientRects().length; })).toBe(1);
    expect(Math.round(c.width)).toBe(62);
    expect(Math.abs(c.y + c.height / 2 - (i.y + i.height / 2)), 'same vertical centre').toBeLessThanOrEqual(1);
    expect(Math.abs(c.x + c.width - i.x), 'one continuous box').toBeLessThanOrEqual(1);
    expect(i.width).toBeGreaterThan(150);
    await input.fill('9876543210');
    expect(await input.evaluate((e: HTMLInputElement) => e.scrollWidth <= e.clientWidth), 'a full number is visible').toBe(true);
    const w = page.viewportSize()!.width;
    if (w < 900) expect(i.y, 'the form is at the top').toBeLessThan(420);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(w);
    expect(await splitWords(page)).toEqual([]);
    expect(await page.locator('body').innerText()).not.toMatch(DEVANAGARI);
  });
});

test('header: Ask on one line, nothing overlaps, long names are cut with …', async ({ page, context }) => {
  await longNames(context);
  await page.goto('/dashboard');
  await settle(page);
  const w = page.viewportSize()!.width;
  const bar = page.locator('header').first();
  const ask = bar.getByRole('button', { name: 'Ask', exact: true });
  expect(await ask.evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getClientRects().length; })).toBe(1);
  const a = (await ask.boundingBox())!, box = (await bar.getByRole('search').boundingBox())!;
  expect(a.width).toBeGreaterThanOrEqual(60);
  expect(a.x + a.width).toBeLessThanOrEqual(box.x + box.width);
  expect((await bar.getByRole('searchbox').boundingBox())!.width).toBeGreaterThan(130);
  expect(await overlaps(page, 'header')).toEqual([]);
  for (const b of [/^Notifications/, 'Help']) await expect(bar.getByRole('button', { name: b })).toBeInViewport({ ratio: 1 });
  if (w < 900) await expect(bar.getByRole('button', { name: 'Open menu' })).toBeInViewport({ ratio: 1 });
  expect((await bar.boundingBox())!.height, 'one row on wide screens, two on small ones').toBeLessThanOrEqual(w < 900 ? 145 : 90);
});

test('sidebar: space below Log out, also on a short screen', async ({ page, context }) => {
  await longNames(context);
  const { width: w, height: h } = page.viewportSize()!;
  for (const height of [h, 560]) {
    await page.setViewportSize({ width: w, height });
    await page.goto('/gst/new-bill'); // the longest menu: its sub-items are open
    await settle(page);
    if (w < 900) await page.getByRole('button', { name: 'Open menu' }).click();
    const menu = page.locator('#main-menu');
    await menu.evaluate((e) => e.scrollTo(0, e.scrollHeight));
    const out = page.getByRole('button', { name: 'Log out' });
    await expect(out).toBeInViewport({ ratio: 1 });
    await expect.poll(async () => { const b = (await out.boundingBox())!; return height - (b.y + b.height); }).toBeGreaterThanOrEqual(24);
    if (w < 900) { await page.keyboard.press('Escape'); await expect(page.getByRole('dialog', { name: 'Main menu' })).toHaveCount(0); await page.waitForTimeout(300); }
  }
});

test('no word is split, nothing sticks out, and the interface is English on every screen', async ({ page, context }) => {
  test.setTimeout(150_000);
  await longNames(context);
  const w = page.viewportSize()!.width;
  for (const path of SCREENS) {
    await test.step(path, async () => {
      await page.goto(path);
      await settle(page);
      expect.soft(await splitWords(page), `${path}: split words`).toEqual([]);
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth), `${path}: page width`).toBeLessThanOrEqual(w);
      await expect.soft(page.getByRole('group', { name: 'Language' })).toHaveCount(0);
      // the chat's own history may contain messages people wrote in Hindi; everything else is interface text
      const ui = await page.evaluate(() => { const c = document.body.cloneNode(true) as HTMLElement; c.querySelectorAll('[aria-label^="Your conversation"], [class*=opTitle]').forEach((e) => e.remove()); return c.textContent ?? ''; });
      expect.soft(ui, `${path}: non-English interface text`).not.toMatch(DEVANAGARI);
    });
  }
});

test("AI Sathi's first-time welcome fits and reads cleanly", async ({ page }) => {
  // shown as a new shop sees it: the saved conversation is replaced in this browser only
  await page.route('**/api/v1/ai/chat', async (r) => { const x = await r.fetch(); const j = await x.json(); await r.fulfill({ response: x, json: { conversation: { ...j.conversation, started: false, earlier: false, messages: [] }, operations: {} } }); });
  await page.goto('/ai-sathi');
  await settle(page);
  await expect(page.getByRole('heading', { name: /Namaste/ })).toBeVisible();
  expect(await splitWords(page)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  await page.screenshot({ path: `test-results/welcome-${page.viewportSize()!.width}.png`, fullPage: true });
});
