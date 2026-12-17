import { expect, test, type Browser, type Page } from '@playwright/test';

// AI Sathi's one persistent conversation, end to end through the real screens, as a brand-new test shop
// (made-up data; it changes nothing else). Runs once on a phone and once on a desktop.
//   - first visit: the Namaste welcome and suggested questions
//   - a suggested question → the welcome is gone; more messages continue the same conversation
//   - refresh, logout + login, and a second device: the same messages, and the welcome never flashes back
//   - a send whose reply is lost on the way, sent again: one message, not two
//   - no "New chat" anywhere; old chat addresses open the one conversation
test.use({ storageState: { cookies: [], origins: [] } });

const PASSWORD = 'E2e-Chai!Ledger27';
const phone = (name: string) => name.startsWith('android');
const tap = (p: Page, isPhone: boolean, l: ReturnType<Page['getByRole']>) => (isPhone ? l.tap() : l.click());
const token = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('ai-erp-auth') ?? '{}').state?.token as string);
const getChat = async (page: Page) => {
  const r = await page.request.get('/api/v1/ai/chat', { headers: { Authorization: `Bearer ${await token(page)}` } });
  return (await r.json()).conversation as { id: string; started: boolean; messages: { role: string; text: string }[] };
};
const userTexts = async (page: Page) => (await getChat(page)).messages.filter((m) => m.role === 'user').map((m) => m.text);

/** Records whether the welcome ever appeared on the page (to catch a flash while history loads). */
const watchWelcome = (page: Page) => page.addInitScript(() => {
  const w = window as unknown as { __welcomeSeen: boolean };
  w.__welcomeSeen = false;
  new MutationObserver(() => { if (document.body?.innerText.includes('Namaste,')) w.__welcomeSeen = true; })
    .observe(document, { childList: true, subtree: true, characterData: true });
});
const welcomeSeen = (page: Page) => page.evaluate(() => (window as unknown as { __welcomeSeen: boolean }).__welcomeSeen);

async function login(browser: Browser, mobile: string, isPhone: boolean, baseURL: string) {
  const ctx = await browser.newContext({ baseURL, ...(isPhone ? { viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 800 } }) });
  const page = await ctx.newPage();
  await watchWelcome(page);
  await page.goto('/login');
  await page.getByLabel('Mobile number').fill(mobile);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await tap(page, isPhone, page.getByRole('button', { name: 'Log in' }));
  await page.waitForURL('**/dashboard');
  return { ctx, page };
}

test('one conversation: welcome once, same chat after refresh, logout/login and another device, no duplicates', async ({ page, browser, baseURL }, info) => {
  test.skip(!['android-360', 'desktop-1280'].includes(info.project.name), 'runs on one phone and one desktop');
  test.setTimeout(180_000);
  const isPhone = phone(info.project.name);
  const mobile = `9${String(Date.now()).slice(-9)}`;

  // a new shop
  await page.goto('/login');
  await tap(page, isPhone, page.getByRole('button', { name: 'Create My Business Account' }));
  await page.getByLabel('Your name').fill('Chat Tester');
  await page.getByLabel('Mobile number').fill(mobile);
  await tap(page, isPhone, page.getByRole('button', { name: 'Next →' }));
  await page.getByLabel('Shop name').fill(`E2E Chat Shop ${mobile.slice(-4)}`);
  await tap(page, isPhone, page.getByRole('button', { name: 'Kirana / Grocery' }));
  await page.getByLabel('Shop address').fill('Test Road, Pune 411001');
  await tap(page, isPhone, page.getByRole('button', { name: 'Next →' }));
  await page.getByLabel('Create a password').fill(PASSWORD);
  await page.getByLabel('Type it again').fill(PASSWORD);
  await tap(page, isPhone, page.getByRole('button', { name: 'Create My Business Account' }));
  await page.waitForURL('**/dashboard', { timeout: 30_000 });

  // first visit: the welcome with the person's name and the suggested questions; no "New chat" anywhere
  await page.goto('/ai-sathi');
  await expect(page.getByRole('heading', { name: 'Namaste, Chat ji!' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'What should we do today?' })).toBeVisible();
  await expect(page.getByText(/new (chat|conversation)/i)).toHaveCount(0);
  expect((await getChat(page)).started).toBe(false);

  // a suggested question goes into the conversation; the welcome is gone for good
  const first = page.waitForResponse((r) => r.url().includes('/api/v1/ai/messages'), { timeout: 120_000 });
  await tap(page, isPhone, page.getByRole('button', { name: 'Who owes me money?' }));
  await first;
  await expect(page.getByRole('heading', { name: /Namaste/ })).toHaveCount(0);
  await expect(page.getByText('Who owes me money?').first()).toBeVisible();
  const chatId = (await getChat(page)).id;
  expect((await getChat(page)).started).toBe(true);

  // a typed message continues the same conversation
  const box = page.getByLabel('Message AI Sathi');
  await box.fill('How much did I sell today?');
  const second = page.waitForResponse((r) => r.url().includes('/api/v1/ai/messages'), { timeout: 120_000 });
  await tap(page, isPhone, page.getByRole('button', { name: 'Send' }));
  await second;
  expect(await userTexts(page)).toEqual(['Who owes me money?', 'How much did I sell today?']);
  expect((await getChat(page)).id).toBe(chatId);

  // the reply is lost on the way (network drop after the server answered); sending again adds it once
  let dropped = false;
  await page.route('**/api/v1/ai/messages', async (route) => {
    if (dropped) return route.continue();
    dropped = true;
    await route.fetch(); // the server receives and answers it…
    await route.abort('connectionreset'); // …but the phone never gets the answer
  });
  await box.fill('Show my GST summary');
  await tap(page, isPhone, page.getByRole('button', { name: 'Send' }));
  await expect(box).toHaveValue('Show my GST summary', { timeout: 60_000 }); // put back in the box, nothing lost
  const retry = page.waitForResponse((r) => r.url().includes('/api/v1/ai/messages'), { timeout: 120_000 });
  await tap(page, isPhone, page.getByRole('button', { name: 'Send' }));
  expect((await (await retry).json()).duplicate).toBe(true);
  await page.unroute('**/api/v1/ai/messages');
  expect(await userTexts(page)).toEqual(['Who owes me money?', 'How much did I sell today?', 'Show my GST summary']);
  await expect(page.getByText('Show my GST summary', { exact: true })).toHaveCount(1);

  // refresh: same messages, the welcome never shows (not even while loading)
  await watchWelcome(page);
  await page.reload();
  await expect(page.getByText('How much did I sell today?', { exact: true })).toBeVisible();
  expect(await welcomeSeen(page)).toBe(false);

  // an old chat address opens the same conversation
  await page.goto('/ai-sathi/ask');
  await page.waitForURL('**/ai-sathi');
  await expect(page.getByText('Show my GST summary', { exact: true })).toBeVisible();

  // log out, log in again: same conversation
  if (isPhone) await page.getByRole('button', { name: 'Open menu' }).tap();
  await tap(page, isPhone, page.getByRole('button', { name: 'Log out' }));
  await page.waitForURL('**/login');
  const again = await login(browser, mobile, isPhone, baseURL!);
  await again.page.goto('/ai-sathi');
  await expect(again.page.getByText('Who owes me money?', { exact: true })).toBeVisible();
  expect(await welcomeSeen(again.page)).toBe(false);
  expect((await getChat(again.page)).id).toBe(chatId);

  // another device (the other screen size) at the same time: same conversation, continues it
  const other = await login(browser, mobile, !isPhone, baseURL!);
  await other.page.goto('/ai-sathi');
  await expect(other.page.getByText('Show my GST summary', { exact: true })).toBeVisible();
  expect(await welcomeSeen(other.page)).toBe(false);
  const otherBox = other.page.getByLabel('Message AI Sathi');
  await otherBox.fill('Which products are running low?');
  const fromOther = other.page.waitForResponse((r) => r.url().includes('/api/v1/ai/messages'), { timeout: 120_000 });
  await tap(other.page, !isPhone, other.page.getByRole('button', { name: 'Send' }));
  await fromOther;
  await again.page.reload();
  await expect(again.page.getByText('Which products are running low?', { exact: true })).toBeVisible();
  expect(await userTexts(again.page)).toHaveLength(4);
  expect((await getChat(other.page)).id).toBe(chatId);

  // the shared test shop (another business) has its own, different conversation
  const login2 = await again.page.request.post('/api/v1/auth/login', { data: { mobile: process.env.E2E_MOBILE, password: process.env.E2E_PASSWORD } });
  const theirs = await again.page.request.get('/api/v1/ai/chat', { headers: { Authorization: `Bearer ${(await login2.json()).token}` } });
  const theirTexts = ((await theirs.json()).conversation.messages as { text: string }[]).map((m) => m.text);
  expect((await theirs.json()).conversation.id).not.toBe(chatId);
  expect(theirTexts).not.toContain('Which products are running low?');

  await again.ctx.close();
  await other.ctx.close();
});
