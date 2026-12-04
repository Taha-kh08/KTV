'use strict';

// Recovery: restore the user's real VPN connection in the packaged app
// after the test switched to a temp profile. Reconnects to a real profile,
// re-enables autoProxy, removes the temp profile, verifies state.

async function main() {
  const { chromium } = await import('file:///C:/Users/taha/.dsh/ux-ui-kit/node_modules/playwright/index.mjs');
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
  const page = browser.contexts()[0].pages().find((p) => p.url().includes('index.html'));

  const st = await page.evaluate(() => window.vpn.getState());
  console.log('current status:', st.status);
  console.log('profiles:', st.profiles.map((p) => `${p.name} [${p.type}] ${p.server}:${p.server_port}`).join('\n  '));

  await page.evaluate(() => window.vpn.setSettings({ autoProxy: true }));
  console.log('autoProxy restored: true');

  const real = st.profiles.find((p) => p.name !== 'PKG-TEST');
  if (!real) {
    console.error('NO REAL PROFILE FOUND - leaving temp profile in place');
    process.exit(1);
  }
  console.log('selecting real profile:', real.name);
  await page.evaluate((id) => window.vpn.selectProfile(id), real.id);

  const connected = await page.waitForFunction(
    () => document.querySelector('#status-chip').dataset.state === 'connected',
    null, { timeout: 30000 }
  );
  console.log('reconnected to real profile:', !!connected);

  await page.evaluate(() => window.vpn.removeProfile('zzz-cleanup-guard'));
  const st2 = await page.evaluate(() => window.vpn.getState());
  const test = st2.profiles.find((p) => p.name === 'PKG-TEST');
  if (test) {
    await page.evaluate((id) => window.vpn.removeProfile(id), test.id);
    console.log('temp PKG-TEST profile removed');
  } else {
    console.log('temp profile already absent');
  }

  const st3 = await page.evaluate(() => window.vpn.getState());
  console.log('final status:', st3.status);
  console.log('final autoProxy:', st3.settings.autoProxy);
  console.log('final profiles:', st3.profiles.map((p) => p.name).join(', '));
  await browser.close();
}

main().catch((e) => { console.error('recovery failed:', e.message); process.exit(1); });
