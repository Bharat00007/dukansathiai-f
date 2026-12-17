import { expect, test, type Locator, type Page, type Request } from '@playwright/test';

// Form validation and the sidebar, at every width in playwright.config.ts (phones, tablet, desktops).
// Invalid input must never reach the API: each check records the requests a form sends. Only one width
// (android-360) actually creates a made-up test shop, to test the final sign-up request.

const press = (l: Locator) => (test.info().project.use.hasTouch ? l.tap() : l.click());
const width = (page: Page) => page.viewportSize()!.width;

/** Records the API calls a page makes (method + path) from now on. */
function watch(page: Page, pattern: RegExp) {
  const seen: string[] = [];
  const on = (r: Request) => { const u = new URL(r.url()); if (u.pathname.startsWith('/api/') && pattern.test(`${r.method()} ${u.pathname}`)) seen.push(`${r.method()} ${u.pathname}`); };
  page.on('request', on);
  return seen;
}

async function settle(page: Page) {
  await page.waitForLoadState('networkidle');
  await expect(page.locator('[role=status][aria-busy=true]')).toHaveCount(0, { timeout: 20_000 });
}

test.describe('sign-up steps (signed out)', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('each step must be complete before Next; Back keeps what was typed; bad passwords never sent', async ({ page }) => {
    const sent = watch(page, /POST \/api\/v1\/auth\/register/);
    await page.goto('/login');
    await press(page.getByRole('button', { name: 'Create My Business Account' }));
    const next = page.getByRole('button', { name: 'Next →' });

    // step 1: everything empty
    await press(next);
    await expect(page.getByText('Step 1 of 3')).toBeVisible();
    await expect(page.getByText('Enter your name.')).toBeVisible();
    await expect(page.getByText('Enter the 10-digit mobile number.')).toBeVisible();
    await expect(page.getByLabel('Your name')).toBeFocused();
    await expect(page.getByLabel('Your name')).toHaveAttribute('aria-invalid', 'true');
    // spaces only, and a bad number
    await page.getByLabel('Your name').fill('   ');
    await page.getByLabel('Mobile number').fill('12345');
    await press(next);
    await expect(page.getByText('Enter your name.')).toBeVisible();
    await expect(page.getByText(/valid 10-digit mobile number/)).toBeVisible();
    await expect(page.getByText('Step 1 of 3')).toBeVisible();
    // valid
    await page.getByLabel('Your name').fill('Asha Verma');
    await expect(page.getByText('Enter your name.')).toHaveCount(0); // typing clears the message
    await page.getByLabel('Mobile number').fill('+91 98000 12345');
    await press(next);
    await expect(page.getByText('Step 2 of 3')).toBeVisible();

    // step 2: empty, then a too-short address
    await press(next);
    await expect(page.getByText('Enter the shop name.')).toBeVisible();
    await expect(page.getByText('Enter the shop address.')).toBeVisible();
    await expect(page.getByLabel('Shop name')).toBeFocused();
    await page.getByLabel('Shop name').fill('Verma Kirana');
    await page.getByLabel('Shop address').fill('Pune');
    await press(next);
    await expect(page.getByText(/Shop address is too short/)).toBeVisible();
    await page.getByLabel('Shop address').fill('Test Road, Pune 411001');

    // Back and forward keep the values
    await press(page.getByRole('button', { name: '← Back' }));
    await expect(page.getByText('Step 1 of 3')).toBeVisible();
    await expect(page.getByLabel('Your name')).toHaveValue('Asha Verma');
    await expect(page.getByLabel('Mobile number')).toHaveValue('+91 98000 12345');
    await press(next);
    await expect(page.getByLabel('Shop name')).toHaveValue('Verma Kirana');
    await expect(page.getByLabel('Shop address')).toHaveValue('Test Road, Pune 411001');
    await press(next);
    await expect(page.getByText('Step 3 of 3')).toBeVisible();

    // step 3
    const create = page.getByRole('button', { name: 'Create My Business Account' });
    await press(create);
    await expect(page.getByText('Create a password.')).toBeVisible();
    await expect(page.getByText('Type the password again.')).toBeVisible();
    const pw = page.getByLabel('Create a password');
    await pw.fill('Green Chai At 7pm!');
    await expect(page.getByText('Spaces are not allowed in the password.').first()).toBeVisible();
    await page.getByLabel('Type it again').fill('Green Chai At 7pm!');
    await press(create);
    await expect(page.getByText('Spaces are not allowed in the password.').first()).toBeVisible();
    await pw.fill('Sh0rt!pw');
    await press(create);
    await expect(page.getByText(/Use at least 12 characters\. Combine uppercase and lowercase letters, numbers and special characters\. Spaces are not allowed\./).first()).toBeVisible();
    await pw.fill('password1234');
    await expect(page.getByText('Strength: Weak')).toBeVisible();
    await pw.fill('Verma-Kirana#Ledger7');
    await expect(page.getByText(/Strength: (Strong|Very strong)/)).toBeVisible();
    await page.getByLabel('Type it again').fill('Verma-Kirana#Ledger8');
    await press(create);
    await expect(page.getByText('The two passwords don’t match.')).toBeVisible();
    await expect(page.getByText('Step 3 of 3')).toBeVisible();
    expect(sent, 'no sign-up request with invalid data').toEqual([]);
  });

  test('a valid sign-up is sent once, however many taps', async ({ page }) => {
    test.skip(test.info().project.name !== 'android-360', 'creates a made-up test shop: one width is enough');
    const sent = watch(page, /POST \/api\/v1\/auth\/register/);
    const mobile = `98${String(Date.now()).slice(-8)}`;
    await page.goto('/login');
    await press(page.getByRole('button', { name: 'Create My Business Account' }));
    await page.getByLabel('Your name').fill('Form Test');
    await page.getByLabel('Mobile number').fill(mobile);
    await press(page.getByRole('button', { name: 'Next →' }));
    await page.getByLabel('Shop name').fill(`Form Test Shop ${mobile.slice(-4)}`);
    await page.getByLabel('Shop address').fill('Test Road, Pune 411001');
    await press(page.getByRole('button', { name: 'Next →' }));
    await page.getByLabel('Create a password').fill('Form-Test#Ledger42');
    await page.getByLabel('Type it again').fill('Form-Test#Ledger42');
    const create = page.getByRole('button', { name: 'Create My Business Account' });
    await Promise.all([create.click(), create.click({ force: true }).catch(() => undefined), create.click({ force: true }).catch(() => undefined)]);
    await page.waitForURL('**/dashboard', { timeout: 30_000 });
    expect(sent).toHaveLength(1);
  });
});

test.describe('login and forgot password (signed out)', () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  test('empty or invalid input is caught before anything is sent', async ({ page }) => {
    const sent = watch(page, /POST \/api\/v1\/auth\/(login|send-otp)/);
    await page.goto('/login');
    await press(page.getByRole('button', { name: 'Log in' }));
    await expect(page.getByText('Enter the 10-digit mobile number.')).toBeVisible();
    await expect(page.getByText('Enter your password.')).toBeVisible();
    await page.locator('#login-mobile').fill('555');
    await press(page.getByRole('button', { name: 'Log in' }));
    await expect(page.getByText(/valid 10-digit mobile number/)).toBeVisible();
    await press(page.getByRole('button', { name: 'Forgot password?' }));
    await page.getByLabel('Mobile number').fill('');
    await press(page.getByRole('button', { name: 'Send code' }));
    await expect(page.getByText('Enter the 10-digit mobile number.')).toBeVisible();
    expect(sent).toEqual([]);
  });
});

test.describe('forms inside the app', () => {
  test('money, bank, business, helper and password dialogs refuse empty or invalid input without sending it', async ({ page }) => {
    const sent = watch(page, /(POST|PATCH) \/api\/v1\/(money|transfers|accounts|business$|users|auth\/change-password)/);
    await page.goto('/accounting/ledger');
    await settle(page);

    await press(page.getByRole('button', { name: /Money received/ }));
    let dlg = page.getByRole('dialog');
    await press(dlg.getByRole('button', { name: 'Save' }));
    await expect(dlg.getByText('Choose the customer who paid.')).toBeVisible();
    await expect(dlg.getByText('Enter the amount.')).toBeVisible();
    await press(dlg.getByRole('button', { name: 'Other money in' }));
    await dlg.getByLabel('Amount (₹)').fill('-5');
    await press(dlg.getByRole('button', { name: 'Save' }));
    await expect(dlg.getByText('Amount cannot be negative.')).toBeVisible();
    await dlg.getByLabel('Amount (₹)').fill('10.555');
    await press(dlg.getByRole('button', { name: 'Save' }));
    await expect(dlg.getByText(/at most 2 digits/)).toBeVisible();
    await press(dlg.getByRole('button', { name: 'Cancel' }));
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await page.goto('/bank-cash');
    await settle(page);
    const addBank = page.getByRole('button', { name: /Add a bank account|Add bank/ }).first();
    if (await addBank.count()) {
      await press(addBank);
      dlg = page.getByRole('dialog');
      await dlg.getByLabel('Last 4 digits').fill('12');
      await press(dlg.getByRole('button', { name: 'Add account' }));
      await expect(dlg.getByText(/Enter a name for the account/)).toBeVisible();
      await expect(dlg.getByText('Enter exactly the last 4 digits.')).toBeVisible();
      await press(dlg.getByRole('button', { name: 'Cancel' }));
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }

    await page.goto('/business-profile');
    await settle(page);
    await press(page.getByRole('button', { name: 'Edit details' }));
    dlg = page.getByRole('dialog');
    await dlg.getByLabel('Shop name').fill('  ');
    await dlg.getByLabel('Shop mobile').fill('123');
    await dlg.getByLabel('PIN code').fill('012345');
    await dlg.getByLabel(/GSTIN/).fill('27ABC');
    await press(dlg.getByRole('button', { name: 'Save' }));
    await expect(dlg.getByText('Enter the shop name.')).toBeVisible();
    await expect(dlg.getByText(/valid 10-digit mobile number/)).toBeVisible();
    await expect(dlg.getByText(/PIN code is 6 digits/)).toBeVisible();
    await expect(dlg.getByText(/GSTIN has 15 characters/)).toBeVisible();
    await expect(dlg.getByLabel('Shop name')).toBeFocused();
    await press(dlg.getByRole('button', { name: 'Cancel' }));
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await press(page.getByRole('button', { name: '+ Add a person' }));
    dlg = page.getByRole('dialog');
    await press(dlg.getByRole('button', { name: 'Add helper' }));
    await expect(dlg.getByText('Enter their name.')).toBeVisible();
    await expect(dlg.getByText('Enter the 10-digit mobile number.')).toBeVisible();
    await expect(dlg.getByText('Create a password for them.')).toBeVisible();
    await press(dlg.getByRole('button', { name: 'Cancel' }));
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await press(page.getByRole('button', { name: 'Change password' }));
    dlg = page.getByRole('dialog');
    await press(dlg.getByRole('button', { name: 'Change password' }));
    await expect(dlg.getByText('Enter your current password.')).toBeVisible();
    await expect(dlg.getByText('Enter a new password.')).toBeVisible();
    await dlg.getByLabel('New password', { exact: true }).fill('has spaces in it 123A!');
    await press(dlg.getByRole('button', { name: 'Change password' }));
    await expect(dlg.getByText('Spaces are not allowed in the password.').first()).toBeVisible();
    await press(dlg.getByRole('button', { name: 'Cancel' }));
    await expect(page.getByRole('dialog')).toHaveCount(0);

    expect(sent, 'no request with invalid data').toEqual([]);
  });

  test('stock and new-customer forms refuse invalid input without sending it', async ({ page }) => {
    const sent = watch(page, /POST \/api\/v1\/(stock|customers|products|movements|inventory)/);
    await page.goto('/inventory');
    await settle(page);
    const stockIn = page.getByRole('button', { name: /Stock In/ }).first();
    if (await stockIn.count()) {
      await press(stockIn);
      const dlg = page.getByRole('dialog');
      const pick = dlg.getByRole('button').filter({ hasText: 'in stock' }).first();
      await expect(pick).toBeVisible();
      await press(pick);
      await press(dlg.getByRole('button', { name: 'Save' }));
      await expect(dlg.getByText('Enter how many.')).toBeVisible();
      await dlg.getByRole('spinbutton').fill('0');
      await press(dlg.getByRole('button', { name: 'Save' }));
      await expect(dlg.getByText('This must be more than 0.')).toBeVisible();
      await press(dlg.getByRole('button', { name: 'Cancel' }));
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }

    await page.goto('/sales');
    await settle(page);
    await press(page.getByRole('button', { name: 'Change' }).first()); // the bill's customer
    const dlg = page.getByRole('dialog');
    await press(dlg.getByRole('button', { name: '+ New customer' }));
    await dlg.getByLabel('Mobile (optional)').fill('99');
    await dlg.getByLabel('Pincode').fill('1234');
    await press(dlg.getByRole('button', { name: 'Add customer' }));
    await expect(dlg.getByText('Enter the customer name.')).toBeVisible();
    await expect(dlg.getByText(/valid 10-digit mobile number/)).toBeVisible();
    await expect(dlg.getByText(/PIN code is 6 digits/)).toBeVisible();
    expect(sent, 'no request with invalid data').toEqual([]);
  });

  test('the API itself refuses the same bad input (frontend checks are not the only guard)', async ({ page }) => {
    test.skip(test.info().project.name !== 'android-360', 'API checks: one run is enough');
    await page.goto('/dashboard');
    const token = await page.evaluate(() => { const raw = localStorage.getItem('ai-erp-auth') ?? localStorage.getItem('auth') ?? ''; try { return JSON.parse(raw).state?.token ?? ''; } catch { return ''; } });
    const auth = token ? { Authorization: `Bearer ${token}` } : {};
    const reg = await page.request.post('/api/v1/auth/register', { data: { ownerName: 'A B', mobile: '9800099999', businessName: 'Shop', businessType: 'kirana_grocery', businessAddress: 'Test Road, Pune', password: 'Has Spaces In It 12!' } });
    expect(reg.status()).toBe(422);
    expect(JSON.stringify(await reg.json())).toContain('Spaces are not allowed');
    const addr = await page.request.post('/api/v1/auth/register', { data: { ownerName: 'A B', mobile: '9800099998', businessName: 'Shop', businessType: 'kirana_grocery', businessAddress: 'Pune', password: 'Valid-Pass#Word42' } });
    expect(addr.status()).toBe(422);
    if (token) {
      expect((await page.request.post('/api/v1/money', { headers: auth, data: { kind: 'income', amount: 0, method: 'cash' } })).status()).toBe(422);
      expect((await page.request.post('/api/v1/customers', { headers: auth, data: { name: 'X Y', mobile: '12345' } })).status()).toBe(422);
      expect((await page.request.patch('/api/v1/business', { headers: auth, data: { address: { line: 'x', pincode: '012345' } } })).status()).toBe(422);
    }
  });
});

test.describe('sidebar', () => {
  test('wide screens: the menu sits beside the page and every link works', async ({ page }) => {
    test.skip(width(page) < 900, 'below 900px the menu is a drawer');
    await page.goto('/dashboard');
    await settle(page);
    await expect(page.getByRole('button', { name: 'Open menu' })).toBeHidden();
    const menu = page.locator('#main-menu');
    await expect(menu).toBeVisible();
    const box = (await menu.boundingBox())!;
    const main = (await page.locator('main').first().boundingBox())!;
    expect(main.x, 'content starts after the menu (no overlap)').toBeGreaterThanOrEqual(box.x + box.width - 1);
    for (const [name, url] of [['Stock / Inventory', /\/inventory/], ['Reports', /\/reports/], ['Dashboard', /\/dashboard/]] as const) {
      await menu.getByRole('link', { name }).click();
      await expect(page).toHaveURL(url);
      await expect(menu.getByRole('link', { name })).toHaveAttribute('aria-current', 'page');
    }
  });

  test('phones and tablets: drawer opens, traps the page, closes on outside tap, Escape, a link, or the current page', async ({ page }) => {
    test.skip(width(page) >= 900, 'the drawer is used below 900px');
    await page.goto('/dashboard');
    await settle(page);
    const open = page.getByRole('button', { name: 'Open menu' });
    const menu = page.locator('#main-menu');
    await expect(menu).toBeHidden();
    await press(open);
    await expect(menu).toBeVisible();
    await expect(open).toHaveAttribute('aria-expanded', 'true');
    expect(await page.evaluate(() => document.body.style.overflow), 'page behind does not scroll').toBe('hidden');
    expect(await page.evaluate(() => document.querySelector('#main-menu')!.contains(document.activeElement)), 'focus moved into the menu').toBe(true);
    const box = (await menu.boundingBox())!;
    expect(box.width).toBeLessThanOrEqual(Math.min(width(page) * 0.86, 320) + 1);
    // outside tap (on the dimmed page to the right of the drawer)
    await page.mouse.click(width(page) - 10, 300);
    await expect(open).toHaveAttribute('aria-expanded', 'false');
    await expect(open).toBeFocused();
    // Escape
    await press(open);
    await page.keyboard.press('Escape');
    await expect(open).toHaveAttribute('aria-expanded', 'false');
    // the page already open
    await press(open);
    await press(menu.getByRole('link', { name: 'Dashboard' }));
    await expect(open).toHaveAttribute('aria-expanded', 'false');
    // another page: navigates, closes, highlights it
    await press(open);
    await press(menu.getByRole('link', { name: 'Reports' }));
    await expect(page).toHaveURL(/\/reports/);
    await expect(open).toHaveAttribute('aria-expanded', 'false');
    await press(open);
    await expect(menu.getByRole('link', { name: 'Reports' })).toHaveAttribute('aria-current', 'page');
    // back button closes it without leaving the page
    await page.goBack();
    await expect(open).toHaveAttribute('aria-expanded', 'false');
    await expect(page).toHaveURL(/\/reports/);
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('');
  });
});
