import { chromium, expect, test, type Browser, type Page, type Request } from '@playwright/test';
import { fileURLToPath } from 'node:url';

// AI Sathi's microphone end to end, with a recorded clip played into a fake microphone (Chromium's
// --use-file-for-fake-audio-capture). The clip goes through the real API to NVIDIA's speech service,
// the words land in the message box, and nothing is sent to the AI until the user presses Send.
// Then: the AI prepares the stock change, the test confirms it, and the stock really changes (test shop only).
// Runs once, in the android-360 and desktop-1280 projects (each builds its own browser with the fake mic).

const clip = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
const channel = process.env.E2E_CHANNEL ?? 'msedge';
const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

test.beforeEach(({}, info) => { test.skip(!['android-360', 'desktop-1280'].includes(info.project.name), 'voice runs on one phone and one desktop'); });

const AI_CHAT = /\/api\/v1\/ai\/(messages|conversations\/[^/]+\/regenerate)/;
const AI_VOICE = /\/api\/v1\/ai\/audio\/transcribe/;

async function open(file: string | null, phone: boolean, baseURL: string): Promise<{ browser: Browser; page: Page; reqs: Request[] }> {
  const args = file ? ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${file}`] : ['--use-fake-device-for-media-stream'];
  const browser = await chromium.launch({ channel, args });
  const ctx = await browser.newContext({
    baseURL, storageState: 'e2e/.auth/state.json', permissions: file ? ['microphone'] : [],
    ...(phone ? { viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, userAgent: ANDROID_UA, deviceScaleFactor: 2.625 } : { viewport: { width: 1280, height: 800 } }),
  });
  // counts microphone tracks still open, to check the mic is switched off after recording
  await ctx.addInitScript(() => {
    const w = window as unknown as { __streams: MediaStream[] };
    w.__streams = [];
    const md = navigator.mediaDevices;
    if (md?.getUserMedia) {
      const g = md.getUserMedia.bind(md);
      md.getUserMedia = async (c) => { const st = await g(c); w.__streams.push(st); return st; };
    }
  });
  const page = await ctx.newPage();
  const reqs: Request[] = [];
  page.on('request', (r) => reqs.push(r));
  return { browser, page, reqs };
}

const mic = (p: Page) => p.getByRole('button', { name: /Speak to AI Sathi|Stop recording/ });
const tap = async (p: Page, phone: boolean, l: ReturnType<Page['getByRole']>) => (phone ? l.tap() : l.click());

for (const lang of ['en', 'hi'] as const) {
  test(`voice (${lang}): record, stop, words in the box, nothing sent until Send, then the change is confirmed`, async ({ baseURL }, info) => {
    test.setTimeout(150_000);
    const phone = info.project.name.startsWith('android');
    const { browser, page, reqs } = await open(clip(`voice-${lang}.wav`), phone, baseURL!);
    try {
      await page.goto('/ai-sathi');
      await expect(mic(page)).toBeVisible();
      // the server has a speech service: the composer records (it shows a timer) rather than browser speech typing
      await tap(page, phone, mic(page));
      await expect(page.getByText(/Recording \d:\d\d/)).toBeVisible();
      await page.waitForTimeout(lang === 'en' ? 4200 : 4600); // the clip is ~3.4 s (en) / ~3.1 s (hi)
      await tap(page, phone, page.getByRole('button', { name: 'Stop recording' }));
      await expect(page.getByText('Turning your voice into text…')).toBeVisible();
      const box = page.getByLabel('Message AI Sathi');
      await expect(box).toHaveValue(lang === 'en' ? /tata salt/i : /टाटा नमक/, { timeout: 30_000 });
      await expect(page.getByText('Check the text, change anything, then press send.')).toBeVisible();
      expect(reqs.filter((r) => AI_VOICE.test(r.url())).length).toBe(1);
      expect(reqs.filter((r) => AI_CHAT.test(r.url())).length).toBe(0); // transcription never asks the AI
      // the microphone is off again (no live audio track)
      expect(await liveTracks(page)).toBe(0);

      // the user can edit the text before sending
      const said = await box.inputValue();
      await box.fill(`${said} `);
      const answered = page.waitForResponse((r) => AI_CHAT.test(r.url()), { timeout: 120_000 });
      await tap(page, phone, page.getByRole('button', { name: 'Send' }));
      const res = await answered;
      expect(res.status()).toBe(200);
      const body = (await res.json()) as { messages: { role: string; text: string; cardType?: string; card_type?: string }[] };
      const replies = body.messages.filter((m) => m.role === 'assistant');
      info.annotations.push({ type: 'reply', description: replies.map((m) => `${m.cardType ?? m.card_type ?? ''} ${m.text}`.trim()).join(' | ').slice(0, 300) });
      expect(reqs.filter((r) => AI_CHAT.test(r.url())).length).toBe(1);
      const card = page.getByRole('button', { name: /Confirm Stock Update/ });
      if (replies.some((m) => (m.cardType ?? m.card_type) === 'stock_update')) {
        await expect(card.last()).toBeVisible();
        const before = await stockOf(page);
        const confirmed = page.waitForResponse((r) => /\/ai\/operations\/[^/]+\/confirm/.test(r.url()), { timeout: 30_000 });
        await tap(page, phone, card.last());
        expect(((await (await confirmed).json()) as { status: string }).status).toBe('completed');
        expect(await stockOf(page)).toBe(before + 10);
      } else {
        // a clarifying question is allowed (e.g. which product), but it must be an answer, not an error
        expect(replies.some((m) => (m.cardType ?? m.card_type) === 'error')).toBe(false);
        expect(replies.length).toBeGreaterThan(0);
      }
    } finally {
      await browser.close();
    }
  });
}

const liveTracks = (p: Page) => p.evaluate(() => (window as unknown as { __streams: MediaStream[] }).__streams.flatMap((x) => x.getTracks()).filter((t) => t.readyState === 'live').length);

/** The test shop's Tata Salt stock, read through the API with the test account. */
async function stockOf(page: Page): Promise<number> {
  const login = await page.request.post('/api/v1/auth/login', { data: { mobile: process.env.E2E_MOBILE, password: process.env.E2E_PASSWORD } });
  const headers = { Authorization: `Bearer ${((await login.json()) as { token: string }).token}` };
  const j = (await (await page.request.get('/api/v1/products?q=Tata%20Salt&limit=1', { headers })).json()) as { items: Record<string, number>[] };
  const p = j.items[0]!;
  return Number(p.stockQty ?? p.stock_qty);
}

test('microphone blocked: a clear message, nothing recorded or sent', async ({ baseURL }, info) => {
  const phone = info.project.name.startsWith('android');
  const { browser, page, reqs } = await open(null, phone, baseURL!);
  try {
    await page.goto('/ai-sathi');
    await tap(page, phone, mic(page));
    await expect(page.getByText(/Microphone is blocked|Couldn’t start the microphone/)).toBeVisible();
    await expect(page.getByText(/Recording \d:\d\d/)).toHaveCount(0);
    expect(reqs.filter((r) => AI_VOICE.test(r.url()) || AI_CHAT.test(r.url())).length).toBe(0);
  } finally {
    await browser.close();
  }
});

test('cancel while recording: nothing is transcribed', async ({ baseURL }, info) => {
  const phone = info.project.name.startsWith('android');
  const { browser, page, reqs } = await open(clip('voice-en.wav'), phone, baseURL!);
  try {
    await page.goto('/ai-sathi');
    await tap(page, phone, mic(page));
    await expect(page.getByText(/Recording \d:\d\d/)).toBeVisible();
    await tap(page, phone, page.getByRole('button', { name: 'Cancel' }));
    await expect(page.getByText(/Recording \d:\d\d/)).toHaveCount(0);
    await expect(page.getByLabel('Message AI Sathi')).toHaveValue('');
    await page.waitForTimeout(800);
    expect(reqs.filter((r) => AI_VOICE.test(r.url())).length).toBe(0);
  } finally {
    await browser.close();
  }
});

test('opening pages, typing and opening menus never call the AI', async ({ page }, info) => {
  const phone = info.project.name.startsWith('android');
  const ai: string[] = [];
  page.on('request', (r) => { if (AI_CHAT.test(r.url()) || AI_VOICE.test(r.url()) || /\/ai\/(health|documents-search)/.test(r.url())) ai.push(r.url()); });
  for (const path of ['/dashboard', '/inventory', '/billing', '/reports', '/business', '/ai-sathi']) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
  }
  const box = page.getByLabel('Message AI Sathi');
  await box.fill('How much stock of Tata Salt is left');
  await box.press('Shift+Enter');
  await page.waitForTimeout(1500);
  if (phone) {
    await page.getByRole('button', { name: 'Open menu' }).tap();
    await page.keyboard.press('Escape');
    // closing the drawer steps back in history: let that finish before loading the page again
    await expect(page.getByRole('dialog', { name: 'Main menu' })).toHaveCount(0);
    await page.waitForTimeout(500);
  }
  await page.goto('/dashboard');
  await page.waitForLoadState('networkidle');
  expect(ai).toEqual([]);
});
