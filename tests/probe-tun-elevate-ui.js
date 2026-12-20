'use strict';

// UI probe for the new Settings TUN elevation button over CDP (isolated instance):
// - hidden while TUN is off
// - shown when TUN is enabled and the app is not elevated
// - persists across reload
// - connecting in TUN mode without elevation shows the updated toast
//
// Run against an instance started with --remote-debugging-port=9222 and an
// isolated --tahavpn-userdata dir.

let failures = 0;
function assert(cond, label) {
  if (cond) console.log(`PASS: ${label}`);
  else { failures += 1; console.error(`FAIL: ${label}`); }
}

async function main() {
  const { chromium } = await import('file:///C:/Users/taha/.dsh/ux-ui-kit/node_modules/playwright/index.mjs');
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
  const ctx = browser.contexts()[0];
  let page = null;
  for (const p of ctx.pages()) {
    if ((p.url() || '').startsWith('file://') && /index\.html/.test(p.url())) { page = p; break; }
  }
  assert(!!page, 'app page found over CDP');
  if (!page) process.exit(1);
  await page.waitForSelector('#splash', { state: 'detached', timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(200);

  const before = await page.evaluate(() => window.vpn.getState());
  assert(before.elevated === false, `test instance is not elevated (elevated=${before.elevated})`);

  await page.click('#nav-settings');
  await page.waitForTimeout(350);
  assert(await page.isVisible('#view-settings'), 'settings view opens');
  assert(!(await page.isVisible('#tun-elevate-row')), 'elevate row hidden while TUN is off');

  // enable TUN -> button appears
  if ((await page.getAttribute('#tun-switch', 'aria-checked')) === 'true') {
    await page.click('#tun-switch');
    await page.waitForTimeout(250);
  }
  assert(!(await page.isVisible('#tun-elevate-row')), 'elevate row still hidden before enabling TUN');
  await page.click('#tun-switch');
  await page.waitForTimeout(350);
  assert((await page.getAttribute('#tun-switch', 'aria-checked')) === 'true', 'TUN switch turns on');
  assert(await page.isVisible('#tun-elevate-row'), 'elevate row shown when TUN on and not elevated');
  assert(await page.isVisible('#tun-elevate'), 'elevate button visible');
  const label = (await page.textContent('#tun-elevate')).trim();
  assert(/مدیر|administrator/i.test(label), `elevate button has a label (${label})`);
  const rowBox = await page.locator('#tun-elevate-row').boundingBox();
  assert(!!rowBox && rowBox.height > 10 && rowBox.width > 40, `elevate row has layout (${rowBox ? `${Math.round(rowBox.width)}x${Math.round(rowBox.height)}` : 'none'})`);

  // persists across reload
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  await page.click('#nav-settings');
  await page.waitForTimeout(300);
  assert((await page.getAttribute('#tun-switch', 'aria-checked')) === 'true', 'TUN stays on after reload');
  assert(await page.isVisible('#tun-elevate-row'), 'elevate row still shown after reload');

  // connecting in TUN mode without elevation -> updated deterministic toast
  let seeded = false;
  let st = await page.evaluate(() => window.vpn.getState());
  if (!st.selectedId) {
    if (!st.profiles.length) {
      seeded = true;
      await page.evaluate(async () => {
        await window.vpn.addLinks('vless://b831381d-6324-4d53-ad4f-8cda48b30811@tun-e2e.example.com:443?encryption=none#Tun-E2E');
      });
      st = await page.evaluate(() => window.vpn.getState());
    }
    await page.evaluate((id) => window.vpn.selectProfile(id), st.profiles[0].id);
  }
  await page.click('#nav-home');
  await page.waitForTimeout(300);
  await page.click('#connect-btn');
  await page.waitForFunction(
    () => {
      const el = document.querySelector('#toast');
      return el && el.classList.contains('is-visible') && el.classList.contains('toast-error');
    },
    null, { timeout: 15000 }
  );
  const toast = (await page.textContent('#toast')).trim();
  assert(/تنظیمات|Settings/.test(toast), `TUN elevation toast points at Settings (${toast})`);
  const st2 = await page.evaluate(() => window.vpn.getState());
  assert(st2.status === 'disconnected' || st2.status === 'error', `status consistent after refusal (${st2.status})`);

  // cleanup: restore TUN and drop the seeded profile
  await page.click('#nav-settings').catch(() => {});
  await page.waitForTimeout(200);
  await page.evaluate(async (tunBefore) => {
    await window.vpn.setSettings({ tun: !!tunBefore });
  }, before.settings.tun);
  if (seeded) {
    const now = await page.evaluate(() => window.vpn.getState());
    const mine = now.profiles.find((p) => p.name === 'Tun-E2E');
    if (mine) await page.evaluate(async (id) => window.vpn.removeProfile(id), mine.id);
  }
  const st3 = await page.evaluate(() => window.vpn.getState());
  assert(!!st3.settings.tun === !!before.settings.tun, 'cleanup restores TUN setting');

  if (failures) {
    await browser.close();
    console.error(`${failures} PROBE FAILURE(S)`);
    process.exit(1);
  }
  await browser.close();
  console.log('TUN ELEVATE UI PROBE PASSED');
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
