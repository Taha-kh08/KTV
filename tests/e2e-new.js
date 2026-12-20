'use strict';

// E2E for the 0.2.0 features: fixed 1024x640 window, themes, version,
// Warp switch (success OR network-error path), backup buttons presence.
// Run against an isolated instance (see tests/e2e.js header):
//   TAHAVPN_USERDATA=%TEMP%\tahavpn-e2e electron.exe . --remote-debugging-port=9222
//   node tests/e2e-new.js

let failures = 0;
function assert(cond, label) {
  if (cond) console.log(`PASS: ${label}`);
  else { failures += 1; console.error(`FAIL: ${label}`); }
}

async function main() {
  const { chromium } = await import('file:///C:/Users/taha/.dsh/ux-ui-kit/node_modules/playwright/index.mjs');
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
  const ctx = browser.contexts()[0];
  const page = ctx.pages().find((p) => p.url().includes('index.html')) || ctx.pages()[0];
  const errors = [];
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', (err) => errors.push(String(err)));

  // launch splash: let the brand finish typing before interacting
  await page.waitForSelector('#splash', { state: 'detached', timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(200);

  const gotoView = async (view) => {
    await page.click(`#nav-${view}`);
    await page.waitForFunction(
      (v) => !document.querySelector(`#view-${v}`).hidden,
      view, { timeout: 5000 }
    );
  };

  // fixed window size
  const size = await page.evaluate(() => ({ w: window.innerWidth, h: window.innerHeight }));
  assert(size.w === 1024 && size.h === 640, `window content is 1024x640 (${size.w}x${size.h})`);

  // version displayed
  const version = await page.textContent('#version-value');
  assert(/^v\d+\.\d+\.\d+/.test(version.trim()), `version shown (${version.trim()})`);

  // themes switch the html[data-theme] attribute and persist (settings view)
  await gotoView('settings');
  await page.click('.theme-swatch[data-value="red"]');
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'red', null, { timeout: 5000 });
  assert(true, 'red/black theme applies');
  await page.click('.theme-swatch[data-value="purple"]');
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'purple', null, { timeout: 5000 });
  assert(true, 'purple/black theme applies');
  await page.reload({ waitUntil: 'networkidle' });
  const themeAfterReload = await page.evaluate(() => ({
    theme: document.documentElement.dataset.theme,
    checked: document.querySelector('.theme-swatch[aria-checked="true"]').dataset.value
  }));
  assert(themeAfterReload.theme === 'purple' && themeAfterReload.checked === 'purple', 'theme persists after reload');
  await gotoView('settings');
  await page.click('.theme-swatch[data-value="blue"]');
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'blue', null, { timeout: 5000 });
  assert(true, 'blue/black theme applies');

  // backup buttons exist and are enabled
  assert(await page.isEnabled('#backup-export'), 'backup export button present');
  assert(await page.isEnabled('#backup-import'), 'backup import button present');

  // warp: toggle on from the home view. Registration needs to reach the
  // Cloudflare API; from a filtered network it fails and must revert
  // cleanly. Both outcomes are valid.
  await gotoView('home');
  await page.click('#warp-switch');
  const outcome = await page.waitForFunction(() => {
    const sw = document.querySelector('#warp-switch');
    const rows = document.querySelectorAll('.server-row').length;
    const busy = sw.classList.contains('is-busy');
    if (busy) return null;
    return { checked: sw.getAttribute('aria-checked'), rows, toast: document.querySelector('#toast').textContent };
  }, null, { timeout: 40000 }).then((h) => h.jsonValue());
  const warpState = await page.evaluate(() => window.vpn.getState());
  if (outcome.checked === 'true' && warpState.warp.enabled) {
    assert(outcome.rows >= 1, `warp enabled; warp row added (rows=${outcome.rows})`);
    await gotoView('home');
    const badge = await page.locator('.server-row[data-warp="true"] .type-badge').first().textContent();
    assert(badge === 'WARP', `warp row carries WARP badge (${badge})`);
    assert(await page.getAttribute('#warp-switch', 'aria-checked') === 'true', 'warp switch stays on');
    // toggle back off (switch lives on the home view) and confirm the row is removed
    await gotoView('home');
    await page.click('#warp-switch');
    await page.waitForFunction(() => {
      const sw = document.querySelector('#warp-switch');
      return !sw.classList.contains('is-busy') && sw.getAttribute('aria-checked') === 'false';
    }, null, { timeout: 20000 });
    const off = await page.evaluate(() => window.vpn.getState());
    assert(!off.warp.enabled && !off.profiles.some((p) => p.id === 'warp-cloudflare'), 'warp off removes the warp profile');
  } else if (outcome.checked === 'false' && !warpState.warp.enabled) {
    assert(/Warp/.test(outcome.toast) || outcome.toast.length > 0, `warp registration failed cleanly with a message ("${outcome.toast}")`);
    assert(outcome.rows === 0, 'failed warp leaves no rows behind');
  } else {
    assert(false, `warp toggle ended in inconsistent state: ${JSON.stringify({ outcome, warp: warpState.warp })}`);
  }

  const anyErrors = errors.filter((e) => !/net::ERR|Failed to load resource/.test(e));
  assert(anyErrors.length === 0, `no renderer errors (${anyErrors.length})`);
  if (anyErrors.length) console.error(anyErrors.slice(0, 5).join('\n'));

  await browser.close();
  console.log(failures === 0 ? 'NEW-FEATURE E2E ALL PASSED' : `${failures} NEW-FEATURE FAILURE(S)`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('e2e-new crashed:', err.message);
  process.exit(1);
});
