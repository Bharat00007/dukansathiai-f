import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Voice input is switched off for now (docs/AI_SATHI_VOICE_INPUT_TEMPORARILY_DISABLED.md): no microphone control
// anywhere, the browser is never asked for the microphone, and typing and every kind of upload still work.
const fixture = (n: string) => fileURLToPath(new URL(`./fixtures/${n}`, import.meta.url));
const AI_CHAT = /\/api\/v1\/ai\/(messages|chat\/regenerate)/;
const touch = () => Boolean(test.info().project.use.hasTouch);

/** Counts every way a page could reach the microphone. */
const watchMic = (page: Page) => page.addInitScript(() => {
  const w = window as unknown as Record<string, unknown> & { __mic: string[] };
  w.__mic = [];
  if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => { w.__mic.push('getUserMedia'); throw new DOMException('blocked by test', 'NotAllowedError'); };
  for (const k of ['MediaRecorder', 'SpeechRecognition', 'webkitSpeechRecognition']) w[k] = class { constructor() { w.__mic.push(k); } start() {} stop() {} static isTypeSupported() { return true; } };
});
const micUsed = (page: Page) => page.evaluate(() => (window as unknown as { __mic: string[] }).__mic);
const settle = async (page: Page) => { await page.waitForLoadState('networkidle'); await expect(page.locator('[role=status][aria-busy=true]')).toHaveCount(0, { timeout: 20_000 }); };

test('no microphone control, no voice wording, and the microphone is never asked for', async ({ page }) => {
  await watchMic(page);
  const voiceCalls: string[] = [];
  page.on('request', (r) => { if (r.url().includes('/ai/audio')) voiceCalls.push(r.url()); });
  for (const path of ['/dashboard', '/ai-sathi', '/ai-sathi/import', '/ai-sathi/scan-bill', '/ai-sathi/documents', '/business-profile']) {
    await page.goto(path);
    await settle(page);
    await expect(page.getByRole('button', { name: /speak|microphone|voice|record(?!s)/i }), path).toHaveCount(0);
    // the chat's own history may contain such words; everything else is interface text
    const ui = await page.evaluate(() => { const c = document.body.cloneNode(true) as HTMLElement; c.querySelectorAll('[aria-label^="Your conversation"], [class*=opTitle]').forEach((e) => e.remove()); return c.textContent ?? ''; });
    expect(ui, path).not.toMatch(/\bspeak\b|microphone|voice input|recording/i);
  }
  // an old link that used to start listening just opens the chat
  await page.goto('/dashboard');
  await page.evaluate(() => { history.pushState({ usr: { listen: true }, key: 'old' }, '', '/ai-sathi'); dispatchEvent(new PopStateEvent('popstate', { state: history.state })); });
  await expect(page.getByLabel('Message AI Sathi')).toBeVisible();
  expect(await micUsed(page)).toEqual([]);
  expect(voiceCalls).toEqual([]);
});

test('the message box and the dashboard box look balanced without it', async ({ page }) => {
  await page.goto('/ai-sathi');
  await settle(page);
  const send = page.getByRole('button', { name: 'Send' });
  const box = (await page.locator('form', { has: send }).locator('> div').first().boundingBox())!;
  const s = (await send.boundingBox())!, up = (await page.getByRole('button', { name: 'Upload file' }).boundingBox())!;
  expect(box.x + box.width - (s.x + s.width), 'Send sits at the right edge').toBeLessThanOrEqual(18);
  expect(Math.abs(s.y + s.height / 2 - (up.y + up.height / 2)), 'Upload and Send on one line').toBeLessThanOrEqual(2);
  await page.goto('/dashboard');
  await settle(page);
  const form = page.locator('form', { has: page.locator('#dashask') });
  await expect(form.getByRole('button')).toHaveCount(2); // Upload a file, Ask
  const clip = (await form.getByRole('button', { name: 'Upload a file' }).boundingBox())!, ask = (await form.getByRole('button', { name: 'Ask' }).boundingBox())!;
  const gap = ask.x - (clip.x + clip.width);
  expect(gap, 'no empty space where the microphone was').toBeGreaterThan(4);
  expect(gap).toBeLessThanOrEqual(12);
  const f = (await form.boundingBox())!;
  expect(f.x + f.width - (ask.x + ask.width)).toBeLessThanOrEqual(10);
});

test('opening pages, typing and opening menus never call the AI', async ({ page }, info) => {
  test.skip(!['android-360', 'desktop-1280'].includes(info.project.name), 'one phone, one desktop');
  const ai: string[] = [];
  page.on('request', (r) => { if (AI_CHAT.test(r.url()) || /\/ai\/(audio|health|documents-search)/.test(r.url())) ai.push(r.url()); });
  for (const path of ['/dashboard', '/inventory', '/sales', '/reports', '/business-profile', '/ai-sathi']) { await page.goto(path); await page.waitForLoadState('networkidle'); }
  const box = page.getByLabel('Message AI Sathi');
  await box.fill('How much stock of Tata Salt is left');
  await box.press('Shift+Enter');
  await page.waitForTimeout(800);
  expect(ai).toEqual([]);
});

test.describe('in a new test shop', () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  test('typing still works and is saved; Excel, CSV, PDF, photo and drag-and-drop still upload', async ({ page }, info) => {
    test.skip(!['android-360', 'desktop-1280'].includes(info.project.name), 'one phone, one desktop');
    test.setTimeout(240_000);
    await watchMic(page);
    const press = (name: string | RegExp) => { const b = page.getByRole('button', { name }).first(); return touch() ? b.tap() : b.click(); };
    const mobile = `9${String(Date.now()).slice(-9)}`;
    await page.goto('/login');
    await press('Create My Business Account');
    await page.getByLabel('Your name').fill('Type Tester');
    await page.getByLabel('Mobile number').fill(mobile);
    await press('Next →');
    await page.getByLabel('Shop name').fill(`E2E Upload Shop ${mobile.slice(-4)}`);
    await press('Kirana / Grocery');
    await page.getByLabel('Shop address').fill('Test Road, Pune 411001');
    await press('Next →');
    await page.getByLabel('Create a password').fill('E2e-Chai!Ledger27');
    await page.getByLabel('Type it again').fill('E2e-Chai!Ledger27');
    await press('Create My Business Account');
    await page.waitForURL('**/dashboard', { timeout: 30_000 });

    // type, send, get an answer, and find it again after a refresh
    await page.goto('/ai-sathi');
    await page.getByLabel('Message AI Sathi').fill('Hello');
    const answered = page.waitForResponse((r) => AI_CHAT.test(r.url()), { timeout: 150_000 });
    await press('Send');
    const res = await answered;
    expect(res.status()).toBe(200);
    expect(((await res.json()) as { messages: { role: string; text: string }[] }).messages.some((m) => m.role === 'assistant' && m.text)).toBe(true);
    await page.reload();
    await expect(page.getByText('Hello', { exact: true })).toBeVisible();

    const picker = () => page.locator('form', { has: page.getByRole('button', { name: 'Send' }) }).locator('input[type=file]');
    // Excel and CSV open the import preview
    for (const [name, file] of [['E2E Excel Soap', fixture('products.xlsx')], ['E2E Csv Rice', { name: 'list.csv', mimeType: 'text/csv', buffer: Buffer.from('Item Name,Selling Price,Purchase Price,Opening Stock,Unit\nE2E Csv Rice,1200,1000,10,bag\n') }]] as const) {
      await page.goto('/ai-sathi');
      const up = page.waitForResponse((r) => r.url().endsWith('/api/v1/ai/imports') && r.request().method() === 'POST');
      await picker().setInputFiles(file as never);
      expect((await up).status()).toBeLessThan(300);
      await page.waitForURL('**/ai-sathi/import/*');
      await expect(page.getByText(name).first()).toBeVisible({ timeout: 20_000 });
    }
    // dropping a file on the message box works the same way
    await page.goto('/ai-sathi');
    await expect(page.getByLabel('Message AI Sathi')).toBeVisible();
    const dropped = page.waitForResponse((r) => r.url().endsWith('/api/v1/ai/imports') && r.request().method() === 'POST');
    const dt = await page.evaluateHandle(() => { const d = new DataTransfer(); d.items.add(new File(['Item Name,Selling Price\nE2E Dropped Tea,90\n'], 'dropped.csv', { type: 'text/csv' })); return d; });
    await page.getByLabel('Message AI Sathi').dispatchEvent('drop', { dataTransfer: dt });
    expect((await dropped).status()).toBeLessThan(300);
    // a PDF invoice and a photo go to the bill reader (what it reads depends on the AI service, so only the upload is checked)
    for (const file of [{ name: 'invoice.pdf', mimeType: 'application/pdf', buffer: readFileSync(fixture('return-policy.pdf')) }, { name: 'bill.png', mimeType: 'image/png', buffer: readFileSync(fixture('bill-photo.png')) }]) {
      await page.goto('/ai-sathi');
      const sent = page.waitForRequest((r) => r.url().endsWith('/api/v1/ai/scan-bill') && r.method() === 'POST', { timeout: 30_000 });
      await picker().setInputFiles(file);
      await page.waitForURL('**/ai-sathi/scan-bill');
      const req = await sent;
      expect(req.headers()['content-type']).toContain('multipart/form-data');
      const r = await req.response().catch(() => null);
      if (r) { info.annotations.push({ type: file.name, description: `${r.status()} ${(await r.text().catch(() => '')).slice(0, 140)}` }); expect([404, 413, 415, 500]).not.toContain(r.status()); }
    }
    expect(await micUsed(page)).toEqual([]);
  });
});
