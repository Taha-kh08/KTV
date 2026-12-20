'use strict';
const { chromium } = await import('file:///C:/Users/taha/.dsh/ux-ui-kit/node_modules/playwright/index.mjs');
const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
const ctx = browser.contexts()[0];
const page = ctx.pages().find((p) => p.url().includes('index.html')) || ctx.pages()[0];
const before = await page.evaluate(() => ({
  views: ['home','servers','import','settings','logs'].map((v) => ({ v, hidden: document.querySelector(`#view-${v}`).hidden })),
  navServers: { found: !!document.querySelector('#nav-servers'), disabled: document.querySelector('#nav-servers')?.disabled, rect: document.querySelector('#nav-servers')?.getBoundingClientRect().toJSON() },
  active: document.querySelector('.side-item[aria-current="page"]')?.id,
  errors: window.__errs || null
}));
console.log(JSON.stringify(before, null, 2));
await page.click('#nav-servers').catch((e) => console.log('click error:', e.message));
await page.waitForTimeout(600);
const after = await page.evaluate(() => ({
  views: ['home','servers'].map((v) => ({ v, hidden: document.querySelector(`#view-${v}`).hidden })),
  active: document.querySelector('.side-item[aria-current="page"]')?.id,
  serverRows: document.querySelectorAll('.server-row').length
}));
console.log(JSON.stringify(after, null, 2));
// also try the programmatic route
const direct = await page.evaluate(() => { try { return typeof selectView; } catch { return 'not-in-scope'; } });
console.log('selectView scope:', direct);
await browser.close();
