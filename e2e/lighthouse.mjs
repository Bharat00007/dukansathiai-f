// Lighthouse (mobile preset: slow 4G + 4x CPU slowdown, simulated) on the production build of the site.
// Usage: node e2e/lighthouse.mjs http://localhost:4173   (needs E2E_MOBILE / E2E_PASSWORD and the API running)
// Logs in once in a real browser page and runs every audit in that same page (the documented Lighthouse + Puppeteer
// way), so the signed-in screens are measured, not the login screen they would otherwise redirect to.
import lighthouse from 'lighthouse';
import puppeteer from 'puppeteer-core'; // the copy Lighthouse itself installs and supports
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const base = process.argv[2] ?? 'http://localhost:4173';
const outDir = resolve('lighthouse');
mkdirSync(outDir, { recursive: true });

const browserPath = process.env.E2E_BROWSER_PATH ?? [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA]
  .filter(Boolean)
  .flatMap((d) => [`${d}\\Microsoft\\Edge\\Application\\msedge.exe`, `${d}\\Google\\Chrome\\Application\\chrome.exe`])
  .find((p) => existsSync(p));
if (!browserPath) throw new Error('No Edge or Chrome found: set E2E_BROWSER_PATH.');

const browser = await puppeteer.launch({ executablePath: browserPath, headless: true, defaultViewport: null });
const page = await browser.newPage();
const rows = [];

async function audit(path) {
  const name = path.replace(/\W+/g, '-').replace(/^-|-$/g, '') || 'home';
  const result = await lighthouse(`${base}${path}`, {
    output: ['json', 'html'], logLevel: 'error', disableStorageReset: true,
    onlyCategories: ['performance', 'accessibility', 'best-practices'],
  }, undefined, page);
  if (!result) { rows.push(`${path}: no result`); return; }
  const [json, html] = result.report;
  writeFileSync(resolve(outDir, `${name}.report.json`), json);
  writeFileSync(resolve(outDir, `${name}.report.html`), html);
  const r = result.lhr;
  const landed = new URL(r.finalDisplayedUrl).pathname;
  if (landed !== path) { rows.push(`${path}: ended on ${landed} instead — not counted`); return; }
  const s = (k) => Math.round((r.categories[k]?.score ?? 0) * 100);
  const a = (k) => r.audits[k]?.displayValue ?? '';
  rows.push(`${path}: performance ${s('performance')}, accessibility ${s('accessibility')}, best practices ${s('best-practices')} | FCP ${a('first-contentful-paint')}, LCP ${a('largest-contentful-paint')}, TBT ${a('total-blocking-time')}, CLS ${a('cumulative-layout-shift')}`);
}

try {
  await audit('/login'); // signed out

  await page.goto(`${base}/login`, { waitUntil: 'networkidle0' });
  await page.locator('input[type=tel]').fill(process.env.E2E_MOBILE ?? '');
  await page.locator('input[type=password]').fill(process.env.E2E_PASSWORD ?? '');
  await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle0' }).catch(() => undefined), page.locator('button[type=submit]').click()]);
  await page.waitForFunction(() => location.pathname === '/dashboard', { timeout: 30_000 });

  for (const p of ['/dashboard', '/sales', '/inventory', '/accounting/ledger']) {
    try { await audit(p); } catch (e) { rows.push(`${p}: lighthouse failed (${e.message})`); }
  }
} finally {
  await browser.close();
}
console.log('\n=== LIGHTHOUSE (mobile) ===\n' + rows.join('\n'));
