import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

// AI Sathi's conversation with the REAL AI model (NVIDIA), as a brand-new isolated test shop each run
// (made-up data only). Then the error paths: a failed load with "Try again", a send that never reaches the
// server, and an expired session. Needs the API with NVIDIA_API_KEY.
test.use({ storageState: { cookies: [], origins: [] } });

const PASSWORD = 'E2e-Chai!Ledger27';
const fixture = (n: string) => fileURLToPath(new URL(`./fixtures/${n}`, import.meta.url));
const isPhone = (name: string) => name.startsWith('android');
/** The answer-mode switches ("Shop & general", "My PDFs", "Both") are radio buttons. */
const mode = (page: Page, phone: boolean, name: string) => (phone ? page.getByRole('radio', { name }).tap() : page.getByRole('radio', { name }).click());
const press = (page: Page, phone: boolean, name: string | RegExp) => (phone ? page.getByRole('button', { name }).tap() : page.getByRole('button', { name }).click());

async function newShop(page: Page, phone: boolean) {
  const mobile = `9${String(Date.now()).slice(-9)}`;
  await page.goto('/login');
  await press(page, phone, 'Create My Business Account');
  await page.getByLabel('Your name').fill('Live Tester');
  await page.getByLabel('Mobile number').fill(mobile);
  await press(page, phone, 'Next →');
  await page.getByLabel('Shop name').fill(`E2E Live Shop ${mobile.slice(-4)}`);
  await press(page, phone, 'Kirana / Grocery');
  await page.getByLabel('Shop address').fill('Test Road, Pune 411001');
  await press(page, phone, 'Next →');
  await page.getByLabel('Create a password').fill(PASSWORD);
  await page.getByLabel('Type it again').fill(PASSWORD);
  await press(page, phone, 'Create My Business Account');
  await page.waitForURL('**/dashboard', { timeout: 30_000 });
  return mobile;
}

/** Sends a message and returns AI Sathi's reply as the server sent it. */
async function say(page: Page, phone: boolean, text: string, viaEnter = false) {
  const box = page.getByLabel('Message AI Sathi');
  await box.fill(text);
  const answered = page.waitForResponse((r) => r.url().includes('/api/v1/ai/messages') && r.request().method() === 'POST', { timeout: 150_000 });
  if (viaEnter && !phone) await box.press('Enter');
  else await press(page, phone, 'Send');
  const res = await answered;
  expect(res.status()).toBe(200);
  const body = (await res.json()) as { messages: { role: string; text: string; cardType?: string; cardData?: Record<string, unknown> }[] };
  const replies = body.messages.filter((m) => m.role === 'assistant');
  expect(replies.length).toBeGreaterThan(0);
  expect(replies.some((m) => m.cardType === 'error' || m.cardType === 'ai_unavailable')).toBe(false);
  await expect(page.getByText(text, { exact: true }).last()).toBeVisible();
  return replies;
}
const textOf = (r: { text: string }[]) => r.map((m) => m.text).join(' ');
const DEVANAGARI = /[ऀ-ॿ]/;

test('real AI: Hello with Enter, refresh, languages, long text, follow-up, and the three answer modes', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-1280', 'uses the real AI model: runs once');
  test.setTimeout(900_000);
  const phone = isPhone(info.project.name);
  await newShop(page, phone);
  await page.goto('/ai-sathi');
  await expect(page.getByRole('heading', { name: 'Namaste, Live ji!' })).toBeVisible();

  // "Hello" with Enter: shown, answered, saved
  const hello = await say(page, phone, 'Hello', true);
  await expect(page.getByRole('heading', { name: /Namaste/ })).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('Hello', { exact: true })).toBeVisible();
  await expect(page.getByText(hello[0]!.text.split('\n')[0]!.slice(0, 40), { exact: false }).first()).toBeVisible();

  // short, long, Hindi, Marathi
  await say(page, phone, 'hi');
  const long = `I run a small kirana shop in Pune. ${'Please explain in simple words how I should keep track of udhaar for my regular customers, what I should check every evening, and how AI Sathi can help me with it. '.repeat(3)}Keep the answer short.`;
  await say(page, phone, long);
  const hi = await say(page, phone, 'नमस्ते, मेरी दुकान में आज कितनी बिक्री हुई?');
  expect(textOf(hi)).toMatch(DEVANAGARI);
  const mr = await say(page, phone, 'माझ्या दुकानात किती उत्पादने आहेत?');
  expect(textOf(mr)).toMatch(DEVANAGARI);

  // a follow-up that needs the earlier message: the price belongs to the product just mentioned
  const ask = await say(page, phone, 'Add a new product called Basmati Rice 5 kg');
  const card0 = ask.find((m) => m.cardType === 'product_confirm');
  let card = card0;
  if (!card) {
    const next = await say(page, phone, '1200');
    card = next.find((m) => m.cardType === 'product_confirm');
    if (!card) card = (await say(page, phone, 'Selling price 1200 rupees, no other details.')).find((m) => m.cardType === 'product_confirm');
  }
  expect(card, 'a Confirm card for the product').toBeTruthy();
  expect(JSON.stringify(card!.cardData)).toMatch(/Basmati/i);
  await expect(page.getByRole('button', { name: /Confirm and Add Product/ }).last()).toBeVisible();

  // "My PDFs" with no documents yet: told plainly, no answer made up
  await mode(page, phone, 'My PDFs');
  const none = await say(page, phone, 'What is the return policy?');
  expect(textOf(none)).toMatch(/haven't uploaded any PDF|couldn't find/i);

  // upload a PDF (stored in R2, details in MongoDB) and ask about it in "My PDFs" and "Both"
  await page.goto('/ai-sathi/documents');
  await page.locator('input[type=file][accept*="pdf"]').setInputFiles(fixture('return-policy.pdf'));
  await expect(page.getByText('Ready', { exact: true }).first()).toBeVisible({ timeout: 120_000 });
  await page.goto('/ai-sathi');
  await mode(page, phone, 'My PDFs');
  const pdf = await say(page, phone, 'Within how many days can goods be returned?');
  expect(textOf(pdf)).toMatch(/7|seven/i);
  await expect(page.getByRole('button', { name: /Source 1: return-policy\.pdf/ }).last()).toBeVisible();
  await mode(page, phone, 'Both');
  const both = await say(page, phone, 'Can opened food items be returned?');
  expect(textOf(both)).toMatch(/not|cannot|can't|no\b/i);

  // everything is still one conversation after a refresh
  await page.reload();
  for (const t of ['Hello', 'Add a new product called Basmati Rice 5 kg', 'Within how many days can goods be returned?']) {
    await expect(page.getByText(t, { exact: true })).toBeVisible();
  }
});

test('"Try again" reloads the conversation after a failed load, without duplicates', async ({ page }, info) => {
  test.skip(!['android-360', 'desktop-1280'].includes(info.project.name), 'one phone, one desktop');
  test.setTimeout(180_000);
  const phone = isPhone(info.project.name);
  await newShop(page, phone);
  await page.goto('/ai-sathi');
  await say(page, phone, 'Hello');

  // the next load fails (the server is briefly unavailable)
  let fail = true;
  await page.route('**/api/v1/ai/chat', (route) => (fail ? route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'unavailable', message: 'The service is temporarily unavailable.' } }) }) : route.continue()));
  await page.reload();
  const alert = page.getByRole('alert');
  await expect(alert).toContainText(/isn't answering|temporarily unavailable/);
  await expect(page.getByText(/This page does not exist/)).toHaveCount(0);
  await expect(page.getByLabel('Message AI Sathi')).toBeEnabled(); // the message box stays usable
  fail = false;
  await press(page, phone, 'Try again');
  await expect(page.getByText('Hello', { exact: true })).toHaveCount(1);
  await expect(page.getByRole('alert')).toHaveCount(0);

  // a send that never reaches the server (offline): message kept in the box, then sent once
  await page.route('**/api/v1/ai/messages', (route) => route.abort('internetdisconnected'), { times: 1 });
  const box = page.getByLabel('Message AI Sathi');
  await box.fill('Which products are running low?');
  await press(page, phone, 'Send');
  await expect(page.getByRole('alert')).toContainText('No connection');
  await expect(box).toHaveValue('Which products are running low?');
  const ok = page.waitForResponse((r) => r.url().includes('/api/v1/ai/messages'), { timeout: 150_000 });
  await press(page, phone, 'Send');
  expect((await ok).status()).toBe(200);
  await page.unroute('**/api/v1/ai/chat');
  await page.reload();
  await expect(page.getByText('Which products are running low?', { exact: true })).toHaveCount(1);
});

test('an expired session goes back to login; another shop never sees this conversation', async ({ page, browser, baseURL }, info) => {
  test.skip(info.project.name !== 'android-360', 'runs once');
  test.setTimeout(180_000);
  await newShop(page, true);
  await page.goto('/ai-sathi');
  await say(page, true, 'Hello');
  const myId = await page.evaluate(async () => {
    const t = JSON.parse(localStorage.getItem('ai-erp-auth') ?? '{}').state?.token;
    return (await (await fetch('/api/v1/ai/chat', { headers: { Authorization: `Bearer ${t}` } })).json()).conversation.id as string;
  });
  // the session token stops being valid (expired or revoked)
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('ai-erp-auth') ?? '{}');
    s.state.token = 'expired.token.value';
    localStorage.setItem('ai-erp-auth', JSON.stringify(s));
  });
  await page.goto('/ai-sathi');
  await page.waitForURL('**/login', { timeout: 20_000 });

  // the shared test shop (a different business) has its own conversation
  const other = await browser.newContext({ baseURL });
  const login = await other.request.post('/api/v1/auth/login', { data: { mobile: process.env.E2E_MOBILE, password: process.env.E2E_PASSWORD } });
  const theirs = await other.request.get('/api/v1/ai/chat', { headers: { Authorization: `Bearer ${(await login.json()).token}` } });
  expect((await theirs.json()).conversation.id).not.toBe(myId);
  const old = await other.request.get(`/api/v1/ai/conversations/${myId}`, { headers: { Authorization: `Bearer ${(await login.json()).token}` } });
  expect((await old.json()).conversation.id).not.toBe(myId); // an old route with another shop's id only ever gives your own
  await other.close();
});
