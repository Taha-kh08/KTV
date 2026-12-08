// Ad-hoc UI screenshots of the renderer at the fixed 1024x640 size.
'use strict';
const fs = require('fs');
const path = require('path');

async function main() {
  const { chromium } = await import('file:///C:/Users/taha/.dsh/ux-ui-kit/node_modules/playwright/index.mjs');
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1024, height: 640 } });
  page.on('pageerror', (e) => console.error('pageerror:', String(e)));
  await page.goto('file:///D:/code%20app%20taha/vpn/renderer/index.html', { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);
  const out = process.argv[2] || 'D:/code app taha/vpn/dist/shots';
  fs.mkdirSync(out, { recursive: true });
  await page.screenshot({ path: path.join(out, 'theme-blue.png') });
  await page.click('.theme-swatch[data-value="red"]');
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(out, 'theme-red.png') });
  await page.click('.theme-swatch[data-value="purple"]');
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(out, 'theme-purple.png') });
  // also import a couple of demo rows so the list look is visible
  await page.fill('#links-input', 'vless://b831381d-6324-4d53-ad4f-8cda48b30811@demo1.example.com:443?encryption=none#Demo-DE-1\nvless://b831381d-6324-4d53-ad4f-8cda48b30811@demo2.example.com:443?encryption=none#Demo-FR-2');
  await page.click('#links-add');
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(out, 'theme-blue-servers.png') });
  await browser.close();
  console.log('saved to ' + out);
}
main().catch((e) => { console.error('shot failed:', e.message); process.exit(1); });
