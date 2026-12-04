'use strict';

// Debug the packaged app over CDP: page state, boot status, console errors.

async function main() {
  const { chromium } = await import('file:///C:/Users/taha/.dsh/ux-ui-kit/node_modules/playwright/index.mjs');
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
  const ctx = browser.contexts()[0];
  console.log('pages:', ctx.pages().map((p) => p.url()));
  const page = ctx.pages().find((p) => p.url().includes('index.html')) || ctx.pages()[0];
  console.log('target url:', page.url());

  const errors = [];
  page.on('console', (msg) => { if (['error', 'warning'].includes(msg.type())) errors.push(`${msg.type()}: ${msg.text()}`); });
  page.on('pageerror', (err) => errors.push('pageerror: ' + String(err)));

  console.log('vpn present:', await page.evaluate(() => !!window.vpn));
  console.log('boot marker:', await page.evaluate(() => document.body.dataset.demo === 'true' ? 'demo' : 'real'));
  console.log('rows:', await page.$$eval('.server-row', (els) => els.length));
  console.log('input value len:', (await page.inputValue('#links-input')).length);

  const direct = await page.evaluate(() => window.vpn.addLinks('ss://YWVzLTI1Ni1nY206eA@1.2.3.4:8388#Dbg').then(
    (r) => JSON.stringify(r),
    (e) => 'ERR: ' + (e && e.message)
  ));
  console.log('direct addLinks:', direct);
  await new Promise((r) => setTimeout(r, 1500));
  console.log('rows after direct:', await page.$$eval('.server-row', (els) => els.length));
  console.log('state:', JSON.stringify(await page.evaluate(() => window.vpn.getState())).slice(0, 400));
  await new Promise((r) => setTimeout(r, 1500));
  console.log('errors:', errors.length ? errors.join(' | ') : 'none');
  await browser.close();
}

main().catch((e) => { console.error('debug crashed:', e.message); process.exit(1); });
