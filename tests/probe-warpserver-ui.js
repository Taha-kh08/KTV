'use strict';

// UI probe for the warpserver error path: with NO server profiles in the
// store, selecting mode=warpserver and pressing connect must surface the
// err.warp-no-upstream toast and stay disconnected.
//
// Usage: launch a FRESH isolated instance first, e.g.
//   TAHAVPN_USERDATA=%TEMP%\tahavpn-e2e-nosrv electron.exe . --remote-debugging-port=9223
//   node tests/probe-warpserver-ui.js

let failures = 0;
function assert(cond, label) {
  if (cond) console.log(`PASS: ${label}`);
  else { failures += 1; console.error(`FAIL: ${label}`); }
}

async function main() {
  const { chromium } = await import('file:///C:/Users/taha/.dsh/ux-ui-kit/node_modules/playwright/index.mjs');
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9223');
  const ctx = browser.contexts()[0];
  let page = null;
  for (const p of ctx.pages()) {
    if ((p.url() || '').startsWith('file://') && /index\.html/.test(p.url())) { page = p; break; }
  }
  assert(!!page, 'app page found over CDP');
  if (!page) process.exit(1);
  await page.waitForSelector('#splash', { state: 'detached', timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(200);

  // enable warp (registers a Cloudflare account); idempotent
  await page.waitForSelector('#warp-switch', { timeout: 10000 });
  await page.reload({ waitUntil: 'networkidle' }).catch(() => {});
  await page.waitForFunction(
    () => !!document.querySelector('#warp-switch'),
    null, { timeout: 10000 }
  );
  const already = await page.getAttribute('#warp-switch', 'aria-checked');
  if (already !== 'true') {
    await page.click('#warp-switch');
    await page.waitForFunction(
      () => document.querySelector('#warp-switch').getAttribute('aria-checked') === 'true',
      null, { timeout: 45000 }
    );
  }
  assert(true, 'warp enabled (registered)');

  // switch to warpserver mode
  await page.click('#warp-mode-group .seg-btn[data-value="warpserver"]');
  await page.waitForFunction(
    () => document.querySelector('#warp-mode-group .seg-btn[data-value="warpserver"]').getAttribute('aria-checked') === 'true',
    null, { timeout: 5000 }
  );
  const hint = await page.textContent('#warp-mode-hint');
  assert(!!hint && hint.trim().length > 0, `mode hint updated (${(hint || '').trim().slice(0, 40)}…)`);
  assert(true, 'mode switched to warpserver');

  // connect with zero upstream servers -> warp-no-upstream toast
  await page.click('#connect-btn');
  await page.waitForFunction(
    () => {
      const el = document.querySelector('#toast');
      return el && el.classList.contains('is-visible') && el.classList.contains('toast-error');
    },
    null, { timeout: 15000 }
  );
  const toastText = (await page.textContent('#toast')).trim();
  assert(/سرور|server/i.test(toastText), `toast is the no-upstream error (${toastText})`);

  // status must leave 'connecting'; 'error' is the designed failed state and
  // the connect button treats it as reconnectable (app.js initConnect)
  const st = await page.evaluate(() => window.vpn.getState());
  assert(st.status === 'error' || st.status === 'disconnected', `status left connecting (${st.status})`);
  const btnMode = await page.getAttribute('#connect-btn', 'data-mode');
  assert(btnMode === 'connect' || btnMode === 'retry', `connect button reconnectable (${btnMode})`);

  if (failures) {
    await browser.close();
    console.error(`${failures} PROBE FAILURE(S)`);
    process.exit(1);
  }
  await browser.close(); // CDP only: the app instance keeps running
  console.log('WARPSERVER UI PROBE PASSED');
}

main().catch((e) => { console.error(e); process.exit(1); });
