import { expect, test, type Page } from '@playwright/test';

// The newest part of the conversation must be readable, not hidden behind the message box (which floats at the
// bottom on phones), and a slow answer says it is still coming. The reply is held back here: no AI is used.
const overlap = (page: Page, sel: string) => page.evaluate((sel) => {
  const end = [...document.querySelectorAll(sel)].at(-1)!.getBoundingClientRect();
  const box = document.querySelector('form textarea')!.closest('form')!.parentElement!.getBoundingClientRect();
  return { hidden: Math.round(end.bottom - Math.min(box.top, innerHeight)), aboveScreen: end.bottom < 0 };
}, sel);

test('the latest message and "Still working on it" are in view above the message box', async ({ page }) => {
  await page.route('**/api/v1/ai/messages', async (r) => { await new Promise((f) => setTimeout(f, 13_000)); await r.abort(); });
  await page.goto('/ai-sathi');
  const box = page.getByLabel('Message AI Sathi');
  await expect(box).toBeVisible();
  const thread = '[aria-label^="Your conversation"]';
  await expect(page.locator(thread)).toBeVisible(); // the test shop already has a conversation
  await expect.poll(async () => (await overlap(page, `${thread} > *`)).hidden, { message: 'the last message on opening' }).toBeLessThanOrEqual(0);

  await box.fill('slow test');
  const send = page.getByRole('button', { name: 'Send' });
  await (test.info().project.use.hasTouch ? send.tap() : send.click());
  const waiting = `${thread} [role=status]`;
  await expect(page.locator(waiting).last()).toContainText('Checking your records…');
  await expect(page.locator(waiting).last()).toContainText('Still working on it…', { timeout: 12_500 });
  await expect.poll(async () => await overlap(page, waiting)).toEqual({ hidden: expect.any(Number), aboveScreen: false });
  expect((await overlap(page, waiting)).hidden, 'covered by the message box').toBeLessThanOrEqual(0);
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}${test.info().project.name}.png` });
  await expect(box).toHaveValue('slow test'); // the request failed: nothing typed is lost
});
