// Photographs screens at the audited widths: node e2e/shots.mjs <outDir> [widths] [path-filter]
// Uses the test account (E2E_MOBILE / E2E_PASSWORD). Read-only. Stretch data: a long shop name and person name
// are put in the browser's own session copy only, to test truncation.
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
const [out, widthsArg, filter] = process.argv.slice(2);
const base = process.env.E2E_BASE_URL ?? 'http://localhost:5173';
const widths = (widthsArg ? widthsArg.split(',') : ['320', '360', '375', '390', '412', '432', '600', '768', '1024', '1280', '1440']).map(Number);
const SCREENS = ['dashboard', 'sales', 'sales/invoice', 'inventory', 'accounting/ledger', 'accounting/profit-loss', 'bank-cash', 'gst', 'gst/new-bill', 'reports', 'business-profile', 'ai-sathi', 'ai-sathi/import', 'ai-sathi/stock-advice', 'ai-sathi/scan-bill', 'ai-sathi/documents'];
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ channel: process.env.E2E_CHANNEL ?? 'msedge' });
const first = await b.newContext({ baseURL: base });
const p0 = await first.newPage();
await p0.goto('/login');
await p0.getByLabel('Mobile number').fill(process.env.E2E_MOBILE);
await p0.getByLabel('Password', { exact: true }).fill(process.env.E2E_PASSWORD);
await p0.getByRole('button', { name: 'Log in' }).click();
await p0.waitForURL('**/dashboard');
const state = await first.storageState();
if (process.env.LONG_NAMES !== '0') for (const o of state.origins) for (const i of o.localStorage) if (i.name === 'ai-erp-auth') {
  const v = JSON.parse(i.value);
  v.state.business.name = 'Shri Lakshmi Narayan Provision Stores and General Merchants';
  v.state.user.name = 'Venkataramanan Subramaniam';
  i.value = JSON.stringify(v);
}
await first.close();
for (const w of widths) {
  const touch = w <= 768;
  const opts = { baseURL: base, viewport: { width: w, height: w <= 432 ? 780 : w <= 768 ? 1024 : 800 }, isMobile: touch, hasTouch: touch, deviceScaleFactor: 1, reducedMotion: 'reduce' };
  const shot = async (page, name, full = false) => page.screenshot({ path: `${out}/${name.replace(/\//g, '_')}@${w}.png`, fullPage: full });
  if (!filter || 'login'.match(filter)) {
    const c = await b.newContext(opts); const p = await c.newPage();
    await p.goto('/login'); await p.waitForLoadState('networkidle'); await shot(p, 'login', true);
    await p.getByRole('button', { name: 'Create My Business Account' }).click(); await shot(p, 'register1');
    await c.close();
  }
  const c = await b.newContext({ ...opts, storageState: state }); const p = await c.newPage();
  for (const s of SCREENS) {
    if (filter && !s.match(filter)) continue;
    await p.goto(`/${s}`); await p.waitForLoadState('networkidle');
    await p.locator('[aria-busy=true]').first().waitFor({ state: 'detached', timeout: 15000 }).catch(() => {});
    await shot(p, s, s !== 'ai-sathi');
  }
  if (!filter || 'sidebar'.match(filter)) {
    await p.goto('/dashboard'); await p.waitForLoadState('networkidle');
    if (w < 900) await p.getByRole('button', { name: 'Open menu' }).click();
    await p.locator('#main-menu').evaluate((e) => e.scrollTo(0, 99999)); await p.waitForTimeout(300); await shot(p, 'sidebar');
  }
  await c.close();
  console.log('done', w);
}
await b.close();
