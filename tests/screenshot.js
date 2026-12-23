'use strict';
// Layout QA + screenshots for the sidebar layout at the fixed 1024x640 size.
// Drives the renderer standalone (demo API) through every view and theme.
const fs = require('fs');
const path = require('path');

let failures = 0;
function assert(cond, label) {
  if (cond) console.log(`PASS: ${label}`);
  else { failures += 1; console.error(`FAIL: ${label}`); }
}

async function main() {
  const { chromium } = await import('file:///C:/Users/taha/.dsh/ux-ui-kit/node_modules/playwright/index.mjs');
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1024, height: 640 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('file:///D:/code%20app%20taha/vpn/renderer/index.html', { waitUntil: 'networkidle' });
  // the launch splash types the brand name then fades: wait for it to leave
  await page.waitForTimeout(800);
  await page.waitForSelector('#splash', { state: 'detached', timeout: 6000 }).catch(() => {});
  await page.waitForTimeout(300);
  const out = process.argv[2] || 'D:/code app taha/vpn/dist/shots';
  fs.mkdirSync(out, { recursive: true });

  // sidebar present with the logo
  assert(await page.isVisible('#sidebar'), 'sidebar visible');
  assert(await page.isVisible('#side-logo'), 'sidebar logo image visible');
  const brandText = await page.textContent('.side-brand .brand-name');
  assert(brandText.trim() === 'KTG', `brand name in sidebar (${brandText.trim()})`);

  // nav labels filled by i18n (no raw keys)
  const labels = await page.$$eval('.side-item .side-label', (els) => els.map((e) => e.textContent.trim()));
  assert(labels.length === 7 && labels.every((l) => l && !l.startsWith('nav.')), `nav labels localized (${labels.join(' | ')})`);

  // demo rows so the server list is populated
  await page.click('#nav-import');
  await page.waitForTimeout(350);
  await page.fill('#links-input', 'vless://b831381d-6324-4d53-ad4f-8cda48b30811@demo1.example.com:443?encryption=none#Demo-DE-1\nvless://b831381d-6324-4d53-ad4f-8cda48b30811@demo2.example.com:443?encryption=none#Demo-FR-2');
  await page.click('#links-add');
  await page.waitForTimeout(600);

  const views = ['home', 'import', 'apps', 'settings', 'logs'];
  for (const view of views) {
    await page.click(`#nav-${view}`);
    await page.waitForTimeout(450);
    const vis = await page.isVisible(`#view-${view}`);
    assert(vis, `view ${view} opens from sidebar`);
    const others = await page.$$eval('.view', (els, name) => els.filter((e) => e.id !== `view-${name}` && !e.hidden).length, view);
    assert(others === 0, `view ${view}: other views hidden`);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1 || document.documentElement.scrollHeight > window.innerHeight + 1);
    assert(!overflow, `view ${view}: no page overflow at 1024x640`);
    await page.screenshot({ path: path.join(out, `view-${view}.png`) });
  }

  // apps view: searchable tile picker, then the routing diagram
  await page.click('#nav-apps');
  await page.waitForTimeout(350);
  const tileCount = await page.$$eval('#appvpn-grid .app-tile', (els) => els.length);
  assert(tileCount === 26, `apps view renders 26 tiles (${tileCount})`);
  const glyphs = await page.$$eval('#appvpn-grid .app-tile-icon', (els) => els.map((e) => (e.innerHTML.includes('<svg') || e.querySelector('.app-monogram') ? 'ok' : 'empty')));
  assert(glyphs.length === 26 && glyphs.every((g) => g === 'ok'), 'every tile shows a brand glyph or monogram');
  await page.fill('#apps-search', 'steam');
  await page.waitForTimeout(200);
  const filtered = await page.$$eval('#appvpn-grid .app-tile', (els) => els.filter((e) => !e.hidden).map((e) => e.dataset.app));
  assert(filtered.length === 1 && filtered[0] === 'steam', `search filters tiles (${filtered.join(',')})`);
  await page.fill('#apps-search', '');
  await page.waitForTimeout(150);
  await page.click('#appvpn-grid .app-tile[data-app="discord"]');
  await page.click('#appvpn-grid .app-tile[data-app="steam"]');
  await page.waitForTimeout(300);
  const pressed = await page.$$eval('#appvpn-grid .app-tile[aria-pressed="true"]', (els) => els.map((e) => e.dataset.app).sort().join(','));
  assert(pressed === 'discord,steam', `tile selection persists (${pressed})`);
  await page.screenshot({ path: path.join(out, 'view-apps-selected.png') });
  await page.click('#apps-next');
  await page.waitForTimeout(550);
  assert(await page.isVisible('#apps-routing'), 'routing diagram opens after next');
  const appNodes = await page.$$eval('#apps-app-nodes [data-node="app"]', (els) => els.map((e) => e.dataset.app).sort().join(','));
  assert(appNodes === 'discord,steam', `routing diagram shows picked apps (${appNodes})`);
  const wires = await page.$$eval('#apps-wires path', (els) => els.length);
  assert(wires === 4, `wires drawn to each node (${wires})`);
  await page.screenshot({ path: path.join(out, 'view-apps-routing.png') });

  // home view shows hero + stats + warp panel with mode segmented
  await page.click('#nav-home');
  await page.waitForTimeout(350);
  assert(await page.isVisible('#connect-btn'), 'connect button on home');
  assert(await page.isVisible('#warp-mode-group'), 'warp mode segmented on home');
  const countryHidden = await page.evaluate(() => document.querySelector('#warp-country-field').hidden);
  assert(countryHidden, 'psiphon country selector hidden in warp mode');
  await page.click('#warp-mode-group [data-value="psiphon"]');
  await page.waitForTimeout(250);
  assert(await page.isVisible('#warp-country-field'), 'psiphon country selector appears in psiphon mode');
  await page.screenshot({ path: path.join(out, 'view-home-psiphon.png') });

  // settings view: close-to-tray + backup (RPC UI section was removed; the
  // Discord id now lives in code only)
  await page.click('#nav-settings');
  await page.waitForTimeout(350);
  assert(!(await page.isVisible('#rpc-switch')), 'rpc switch removed from settings');
  assert(!(await page.isVisible('#rpc-client-id')), 'rpc client id input removed from settings');
  assert(await page.isVisible('#closetotray-switch'), 'close-to-tray switch in settings');
  assert(await page.isEnabled('#backup-export'), 'backup export button present');
  assert(await page.isEnabled('#backup-import'), 'backup import button present');

  // themes still work from settings view
  await page.click('.theme-swatch[data-value="green"]');
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'green', null, { timeout: 5000 });
  assert(true, 'green theme applies from new layout');
  await page.screenshot({ path: path.join(out, 'view-settings-green.png') });
  await page.click('.theme-swatch[data-value="rose"]');
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'rose', null, { timeout: 5000 });
  assert(true, 'rose theme applies');
  await page.screenshot({ path: path.join(out, 'view-settings-rose.png') });
  await page.click('.theme-swatch[data-value="blue"]');
  await page.waitForTimeout(400);

  // english layout sanity
  await page.click('.lang-btn[data-lang="en"]');
  await page.waitForFunction(() => document.documentElement.dir === 'ltr', null, { timeout: 5000 });
  await page.click('#nav-home');
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(out, 'view-home-en.png') });
  await page.click('.lang-btn[data-lang="fa"]');

  const realErrors = errors.filter((e) => !/net::ERR|Failed to load resource/.test(e));
  assert(realErrors.length === 0, `no renderer errors (${realErrors.length})`);
  if (realErrors.length) console.error(realErrors.slice(0, 5).join('\n'));

  await browser.close();
  console.log(`shots saved to ${out}`);
  console.log(failures === 0 ? 'LAYOUT QA PASSED' : `${failures} LAYOUT QA FAILURE(S)`);
  process.exit(failures === 0 ? 0 : 1);
}
main().catch((e) => { console.error('qa failed:', e.message); process.exit(1); });
