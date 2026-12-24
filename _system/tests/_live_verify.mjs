import { chromium } from 'playwright';
import path from 'path';

const url = 'http://127.0.0.1:47373';
const out = path.resolve('docs/screenshots/dashboard.png');
const errors = [];
const browser = await chromium.launch({ headless: true, channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text()); });

await page.goto(url, { waitUntil: 'networkidle', timeout: 25000 });
await page.waitForTimeout(1200);

// Unlock using the PIN explicitly provided by the user for testing
const pinInput = page.locator('input[type="password"], input[inputmode="numeric"]').first();
if (await pinInput.count() > 0 && await pinInput.isVisible()) {
  await pinInput.fill('123456');
  const btn = page.getByRole('button', { name: /verify|unlock|enter|submit/i }).first();
  if (await btn.count() > 0) await btn.click();
  else await pinInput.press('Enter');
  await page.waitForTimeout(2500);
}

await page.waitForLoadState('networkidle').catch(() => {});
await page.waitForTimeout(1500);

const bodyTxt = await page.innerText('body').catch(() => '');
if (/verify pin|wrong pin/i.test(bodyTxt)) {
  console.log('STILL_LOCKED');
  await browser.close();
  process.exit(2);
}

// 1. Save fresh Dashboard screenshot
await page.screenshot({ path: out, fullPage: false });
console.log('SAVED_DASHBOARD:' + out);

// Check single-line top bar height
const barInfo = await page.evaluate(() => {
  const el = document.querySelector('.sd-dash-brand-bar');
  if (!el) return 'NO_BAR';
  const r = el.getBoundingClientRect();
  return 'BAR_H=' + Math.round(r.height) + ',OVERFLOW=' + (el.scrollWidth > el.clientWidth);
});
console.log(barInfo);

// 2. Smoke-check key tabs
for (const navLabel of ['Invoices', 'Financial Books', 'Reports', 'System Health']) {
  try {
    const b = page.locator('.nav-btn', { hasText: navLabel }).first();
    if (await b.count() > 0) {
      await b.click();
      await page.waitForTimeout(900);
      console.log('VISITED:' + navLabel);
    } else {
      console.log('NOT_IN_SIDEBAR:' + navLabel);
    }
  } catch (e) {
    console.log('NAV_ERR:' + navLabel + ':' + e.message);
  }
}

console.log('ERROR_COUNT:' + errors.length);
if (errors.length) console.log(errors.slice(0, 10).join('\n'));
await browser.close();
