'use strict';

// End-to-end drive of a TahaVPN instance over CDP.
//
// Run against an ISOLATED test instance so the user's real session is never
// disturbed (its userData is separate, so the single-instance lock does not
// block a second app copy):
//
//   TAHAVPN_USERDATA=%TEMP%\tahavpn-e2e electron.exe . --remote-debugging-port=9222
//   node tests/e2e.js
//
// The script adds its own test profiles and removes exactly what it added.

const TEST_LINK_NAME = 'E2E-Reality';
const TEST_MANUAL_HOST = 'e2e-manual.example.com';

let failures = 0;
function assert(cond, label) {
  if (cond) console.log(`PASS: ${label}`);
  else { failures += 1; console.error(`FAIL: ${label}`); }
}

const errors = [];

async function waitDisconnected(page, timeout = 15000) {
  await page.waitForFunction(
    () => document.querySelector('#status-chip').dataset.state === 'disconnected',
    null, { timeout }
  );
}

async function gotoView(page, view) {
  await page.click(`#nav-${view}`);
  await page.waitForFunction(
    (v) => !document.querySelector(`#view-${v}`).hidden,
    view, { timeout: 5000 }
  );
}

async function main() {
  const { chromium } = await import('file:///C:/Users/taha/.dsh/ux-ui-kit/node_modules/playwright/index.mjs');
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
  const ctx = browser.contexts()[0];
  const page = ctx.pages().find((p) => p.url().includes('index.html')) || ctx.pages()[0];
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', (err) => errors.push(String(err)));

  // launch splash types the brand then fades: don't let it swallow clicks
  await page.waitForSelector('#splash', { state: 'detached', timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(200);

  const realBridge = await page.evaluate(() => !!window.vpn && !('_stopTraffic' in window.vpn));
  assert(realBridge, 'real preload bridge present');

  const state0 = await page.evaluate(() => window.vpn.getState());
  const rowsBefore = state0.profiles.length;

  // fresh reality keypair so the config validates
  const { execFileSync } = require('child_process');
  const sb = 'D:\\code app taha\\vpn\\bin\\sing-box.exe';
  const kp = execFileSync(sb, ['generate', 'reality-keypair']).toString();
  const pbk = /PublicKey:\s*(\S+)/.exec(kp)[1];
  const link = `vless://b831381d-6324-4d53-ad4f-8cda48b30811@e2e.example.com:443?encryption=none&security=reality&sni=www.microsoft.com&fp=chrome&pbk=${pbk}&sid=6ba85179&type=tcp&flow=xtls-rprx-vision#${TEST_LINK_NAME}`;

  await gotoView(page, 'import');
  await page.fill('#links-input', link);
  await page.click('#links-add');
  await page.waitForFunction(
    (n) => document.querySelectorAll('.server-row').length === n + 1,
    rowsBefore, { timeout: 8000 }
  );
  assert(true, 'imported link appears in server list');

  const st1 = await page.evaluate(() => window.vpn.getState());
  const testProfile = st1.profiles.find((p) => p.name === TEST_LINK_NAME);
  assert(!!testProfile, 'test profile stored');
  await page.evaluate((id) => window.vpn.selectProfile(id), testProfile.id);
  // the server list lives on the home dashboard
  await gotoView(page, 'home');
  const row = page.locator('.server-row', { hasText: TEST_LINK_NAME });
  assert((await row.locator('.server-select').getAttribute('aria-pressed')) === 'true', 'test profile selected');

  // tcp ping: THIS row's badge leaves idle; fake host answers no-reply or a value
  const badge = row.locator('.ping-badge');
  await badge.waitFor({ state: 'visible', timeout: 8000 });
  await page.waitForFunction(
    (pid) => {
      const el = document.querySelector(`[data-ping-id="${pid}"]`);
      return el && el.dataset.level !== 'idle';
    },
    testProfile.id, { timeout: 20000 }
  );
  const pingText = await badge.textContent();
  assert(pingText === 'بدون پاسخ' || /\d+ ms/.test(pingText), `ping badge shows result (${pingText})`);

  // connect the test profile end to end (connect button lives on Home)
  await gotoView(page, 'home');
  const st2 = await page.evaluate(() => window.vpn.getState());
  if (st2.status !== 'disconnected') {
    await page.evaluate(() => window.vpn.disconnect());
    await waitDisconnected(page);
  }
  await page.click('#connect-btn');
  await page.waitForFunction(
    () => document.querySelector('#status-chip').dataset.state === 'connected',
    null, { timeout: 25000 }
  );
  assert(true, 'connect reaches connected state');
  const mode = await page.getAttribute('#connect-btn', 'data-mode');
  assert(mode === 'stop', 'connect button switches to stop mode');

  await page.click('#connect-btn');
  await waitDisconnected(page);
  assert(true, 'disconnect returns to disconnected state');

  // language switch to English (topbar, visible from any view)
  await page.click('.lang-btn[data-lang="en"]');
  await page.waitForFunction(() => document.documentElement.dir === 'ltr', null, { timeout: 5000 });
  const title = await page.textContent('#status-title');
  assert(title === 'Disconnected', `English status title is Disconnected (${title})`);

  // manual form: trojan entry
  await gotoView(page, 'import');
  await page.click('#tab-manual');
  await page.click('[data-group="type"] [data-value="trojan"]');
  await page.fill('#m-server', TEST_MANUAL_HOST);
  await page.fill('#m-port', '443');
  await page.fill('#m-password', 'e2epass');
  await page.click('#manual-add');
  await page.waitForFunction(
    (n) => document.querySelectorAll('.server-row').length === n + 2,
    rowsBefore, { timeout: 8000 }
  );
  assert(true, 'manual trojan entry added');

  // two-step delete on the manual row (home dashboard list)
  await gotoView(page, 'home');
  const manualRow = page.locator('.server-row', { hasText: TEST_MANUAL_HOST });
  const del = manualRow.locator('.row-delete');
  await del.click();
  assert((await del.getAttribute('data-confirm')) === 'true', 'delete requires confirmation');
  await del.click();
  await page.waitForFunction(
    (n) => document.querySelectorAll('.server-row').length === n + 1,
    rowsBefore, { timeout: 8000 }
  );
  assert(true, 'confirmed delete removes row');

  // remove the link test profile
  const del2 = row.locator('.row-delete');
  await del2.click();
  await del2.click();
  await page.waitForFunction(
    (n) => document.querySelectorAll('.server-row').length === n,
    rowsBefore, { timeout: 8000 }
  );
  assert(true, 'cleanup: only original profiles remain');

  // restore language
  await page.click('.lang-btn[data-lang="fa"]');

  const anyErrors = errors.filter((e) => !/net::ERR|Failed to load resource/.test(e));
  assert(anyErrors.length === 0, `no renderer errors (${anyErrors.length})`);
  if (anyErrors.length) console.error(anyErrors.slice(0, 5).join('\n'));

  await browser.close();
  console.log(failures === 0 ? 'E2E ALL PASSED' : `${failures} E2E FAILURE(S)`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('E2E crashed:', err.message);
  process.exit(1);
});
