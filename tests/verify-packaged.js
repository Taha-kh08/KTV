'use strict';

// Packaged-app core verification over CDP:
// - removes any leftover test profiles from earlier runs
// - adds a temp profile, disables autoProxy, CONNECTS (spawns sing-box from app.asar.unpacked)
// - asserts connected, disconnects, removes the temp profile
// The user's own configs are never touched.

async function main() {
  const { execFileSync } = require('child_process');
  const sb = 'D:\\code app taha\\vpn\\bin\\sing-box.exe';
  const kp = execFileSync(sb, ['generate', 'reality-keypair']).toString();
  const pbk = /PublicKey:\s*(\S+)/.exec(kp)[1];
  const link = `vless://b831381d-6324-4d53-ad4f-8cda48b30811@e2e.example.com:443?encryption=none&security=reality&sni=www.microsoft.com&fp=chrome&pbk=${pbk}&sid=6ba85179&type=tcp&flow=xtls-rprx-vision#PKG-TEST`;

  const { chromium } = await import('file:///C:/Users/taha/.dsh/ux-ui-kit/node_modules/playwright/index.mjs');
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
  const page = browser.contexts()[0].pages().find((p) => p.url().includes('index.html'));

  let failures = 0;
  const assert = (cond, label) => {
    if (cond) console.log(`PASS: ${label}`);
    else { failures += 1; console.error(`FAIL: ${label}`); }
  };

  // snapshot + cleanup old test artifacts
  const state0 = await page.evaluate(() => window.vpn.getState());
  console.log(`existing profiles: ${state0.profiles.length}`);
  for (const p of state0.profiles) {
    if (p.name === 'PKG-TEST' || p.name === 'E2E-Reality' || p.name === 'Dbg') {
      await page.evaluate((id) => window.vpn.removeProfile(id), p.id);
      console.log(`removed leftover test profile: ${p.name}`);
    }
  }

  await page.evaluate(() => window.vpn.setSettings({ autoProxy: false }));
  const added = await page.evaluate((l) => window.vpn.addLinks(l), link);
  assert(added.added === 1, 'temp test profile added');

  const st = await page.evaluate(() => window.vpn.getState());
  const testProfile = st.profiles.find((p) => p.name === 'PKG-TEST');
  await page.evaluate((id) => window.vpn.selectProfile(id), testProfile.id);

  // the real test: packaged app spawns sing-box from app.asar.unpacked
  await page.evaluate(() => window.vpn.connect());
  const connected = await page.waitForFunction(
    () => document.querySelector('#status-chip').dataset.state === 'connected',
    null, { timeout: 25000 }
  );
  assert(!!connected, 'packaged app reaches connected state (core spawned)');

  await page.evaluate(() => window.vpn.disconnect());
  await page.waitForFunction(
    () => document.querySelector('#status-chip').dataset.state === 'disconnected',
    null, { timeout: 15000 }
  );
  assert(true, 'packaged app disconnects cleanly');

  await page.evaluate((id) => window.vpn.removeProfile(id), testProfile.id);
  const final = await page.evaluate(() => window.vpn.getState());
  assert(!final.profiles.some((p) => p.name === 'PKG-TEST'), 'temp profile removed');
  assert(final.profiles.length === state0.profiles.filter((p) => !['PKG-TEST', 'E2E-Reality', 'Dbg'].includes(p.name)).length, 'user configs untouched');

  await browser.close();
  console.log(failures === 0 ? 'PACKAGED CORE TEST PASSED' : `${failures} FAILURE(S)`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => { console.error('packaged test crashed:', e.message); process.exit(1); });
