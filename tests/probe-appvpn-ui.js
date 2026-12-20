'use strict';

// UI probe for the per-app VPN view over CDP (isolated instance):
// - 6 app chips render and toggle
// - selection + master switch persist across reload
// - admin badge reflects the (non-elevated) test process
// - connecting in per-app mode without elevation surfaces the error toast
// - cleanup restores the previous appVpn settings
//
// Run against an instance started with TAHAVPN_USERDATA + CDP 9222.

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
  const avBefore = (before.settings.appVpn) || { enabled: false, apps: [] };

  // open the apps view
  await page.click('#nav-apps');
  await page.waitForTimeout(400);
  assert(await page.isVisible('#view-apps'), 'apps view opens from sidebar');
  const chips = await page.$$eval('#appvpn-grid .app-chip', (els) => els.map((e) => e.dataset.app));
  assert(chips.length === 6 && chips.join(',') === 'discord,youtube,twitch,steam,riot,epic', `6 app chips in order (${chips.join(',')})`);

  // pick discord + steam, enable master
  await page.click('#appvpn-grid .app-chip[data-app="discord"]');
  await page.click('#appvpn-grid .app-chip[data-app="steam"]');
  await page.click('#appvpn-switch');
  await page.waitForTimeout(400);
  const st1 = await page.evaluate(() => window.vpn.getState());
  assert(st1.settings.appVpn.enabled === true, 'master switch stored enabled');
  assert(JSON.stringify([...st1.settings.appVpn.apps].sort()) === '["discord","steam"]', `picked apps stored (${st1.settings.appVpn.apps.join(',')})`);
  const pressed = await page.$$eval('#appvpn-grid .app-chip[aria-pressed="true"]', (els) => els.map((e) => e.dataset.app).sort().join(','));
  assert(pressed === 'discord,steam', `chips show pressed state (${pressed})`);

  // admin badge: the test instance runs non-elevated
  const badge = (await page.textContent('#appvpn-admin-badge')).trim();
  assert(badge === 'no admin', `admin badge shows no admin (${badge})`);
  assert(await page.isVisible('#appvpn-elevate'), 'elevate button offered when not elevated');

  // persistence across reload
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  await page.click('#nav-apps');
  await page.waitForTimeout(300);
  const pressed2 = await page.$$eval('#appvpn-grid .app-chip[aria-pressed="true"]', (els) => els.map((e) => e.dataset.app).sort().join(','));
  assert(pressed2 === 'discord,steam', `selection persists after reload (${pressed2})`);
  const sw = await page.getAttribute('#appvpn-switch', 'aria-checked');
  assert(sw === 'true', 'master switch persists after reload');

  // unknown ids are filtered by main: try to sneak one in
  const st2 = await page.evaluate(async () => {
    const s = await window.vpn.setSettings({ appVpn: { apps: ['discord', 'not-an-app'] } });
    return s.appVpn.apps;
  });
  assert(JSON.stringify(st2) === '["discord"]', `invalid app ids filtered (${JSON.stringify(st2)})`);

  // connect without elevation -> deterministic error toast, no tunnel side effects
  // (a selected profile is required first; a fake link never reaches the core
  // because the elevation check throws before any process starts)
  let seeded = false;
  let stSel = await page.evaluate(() => window.vpn.getState());
  if (!stSel.selectedId) {
    if (!stSel.profiles.length) {
      seeded = true;
      await page.evaluate(async () => {
        await window.vpn.addLinks('vless://b831381d-6324-4d53-ad4f-8cda48b30811@appvpn-e2e.example.com:443?encryption=none#AppVpn-E2E');
      });
      stSel = await page.evaluate(() => window.vpn.getState());
    }
    await page.evaluate((id) => window.vpn.selectProfile(id), stSel.profiles[0].id);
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
  assert(/مدیر|administrator/i.test(toast), `elevation toast shown (${toast})`);
  const st3 = await page.evaluate(() => window.vpn.getState());
  // the elevation check throws before anything starts: status never left
  // 'disconnected' (no half-open tunnel state to clean up)
  assert(st3.status === 'disconnected' || st3.status === 'error', `status consistent after refusal (${st3.status})`);

  // cleanup: restore the previous appVpn settings and drop the seeded profile
  await page.evaluate(async (av) => {
    await window.vpn.setSettings({ appVpn: { enabled: !!av.enabled, apps: av.apps || [] } });
  }, avBefore);
  if (seeded) {
    const stNow = await page.evaluate(() => window.vpn.getState());
    const mine = stNow.profiles.find((p) => p.name === 'AppVpn-E2E');
    if (mine) await page.evaluate(async (id) => window.vpn.removeProfile(id), mine.id);
  }
  const st4 = await page.evaluate(() => window.vpn.getState());
  assert(st4.settings.appVpn.enabled === !!avBefore.enabled
    && JSON.stringify(st4.settings.appVpn.apps) === JSON.stringify(avBefore.apps || []),
    'cleanup restores previous appVpn settings');

  if (failures) {
    await browser.close();
    console.error(`${failures} PROBE FAILURE(S)`);
    process.exit(1);
  }
  await browser.close(); // CDP only: the app instance keeps running
  console.log('APPVPN UI PROBE PASSED');
}

main().catch((e) => { console.error(e); process.exit(1); });
