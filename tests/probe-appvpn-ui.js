'use strict';

// UI probe for the redesigned per-app VPN flow over CDP (isolated instance):
// - picker: 26 tiles with brand glyphs/monograms, live search (fa + en aliases)
// - selection persists; next stores {enabled, apps} and opens the routing diagram
// - routing diagram: nodes + SVG wires, custom listbox menus (no native select),
//   primary / per-app / rest route changes persist and survive reload
// - non-elevated connect surfaces the elevation toast without side effects
// - cleanup restores the previous appVpn settings and removes seeded profiles
//
// Run against an isolated instance started with --tahavpn-userdata and CDP.

let failures = 0;
function assert(cond, label) {
  if (cond) console.log(`PASS: ${label}`);
  else { failures += 1; console.error(`FAIL: ${label}`); }
}

async function main() {
  const port = process.env.KTG_PORT || '9222';
  const { chromium } = await import('file:///C:/Users/taha/.dsh/ux-ui-kit/node_modules/playwright/index.mjs');
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
  const ctx = browser.contexts()[0];
  let page = null;
  for (const p of ctx.pages()) {
    if ((p.url() || '').startsWith('file://') && /index\.html/.test(p.url())) { page = p; break; }
  }
  assert(!!page, 'app page found over CDP');
  if (!page) process.exit(1);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.waitForSelector('#splash', { state: 'detached', timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(200);

  const before = await page.evaluate(() => window.vpn.getState());
  const avBefore = JSON.parse(JSON.stringify(before.settings.appVpn || { enabled: false, apps: [], routes: {}, primary: 'auto', rest: 'direct' }));
  const seededIds = [];

  // seed two fake servers (documentation IPs: ping will be null, never dialed)
  if (!before.profiles.length) {
    await page.evaluate(async () => {
      await window.vpn.addLinks([
        'vless://b831381d-6324-4d53-ad4f-8cda48b30811@appvpn-e2e.example.com:443?encryption=none#AppVpn-E2E-EU',
        'vless://b831381d-6324-4d53-ad4f-8cda48b30811@appvpn-e2e.example.com:443?encryption=none#AppVpn-E2E-US'
      ].join('\n'));
    });
    await page.waitForTimeout(300);
    const st = await page.evaluate(() => window.vpn.getState());
    for (const p of st.profiles) if (/^AppVpn-E2E/.test(p.name)) seededIds.push(p.id);
  }

  // deterministic start: picker step with nothing selected
  await page.evaluate(async () => {
    await window.vpn.setSettings({ appVpn: { enabled: false, apps: [], routes: {}, primary: 'auto', rest: 'direct' } });
  });
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  await page.waitForSelector('#splash', { state: 'detached', timeout: 8000 }).catch(() => {});
  await page.click('#nav-apps');
  await page.waitForTimeout(450);
  assert(await page.isVisible('#view-apps'), 'apps view opens from sidebar');
  assert(await page.isVisible('#apps-picker'), 'picker step shown first');
  assert(!(await page.isVisible('#apps-routing')), 'routing step hidden initially');

  const tiles = await page.$$eval('#appvpn-grid .app-tile', (els) => els.map((e) => ({ id: e.dataset.app, label: e.getAttribute('aria-label'), svg: !!e.querySelector('.app-tile-icon svg'), mono: !!e.querySelector('.app-tile-icon .app-monogram') })));
  assert(tiles.length === 26, `26 app/game tiles (${tiles.length})`);
  assert(tiles.every((t) => t.label && (t.svg || t.mono)), 'every tile has an accessible label and glyph');

  // search: Persian alias, English alias, no results
  await page.fill('#apps-search', 'اسپاتی');
  await page.waitForTimeout(200);
  let visible = await page.$$eval('#appvpn-grid .app-tile', (els) => els.filter((e) => !e.hidden).map((e) => e.dataset.app));
  assert(visible.length === 1 && visible[0] === 'spotify', `Persian search finds Spotify (${visible.join(',')})`);
  await page.fill('#apps-search', 'counter');
  await page.waitForTimeout(150);
  visible = await page.$$eval('#appvpn-grid .app-tile', (els) => els.filter((e) => !e.hidden).map((e) => e.dataset.app));
  assert(visible.includes('cs2'), `keyword search finds Counter-Strike 2 (${visible.join(',')})`);
  await page.fill('#apps-search', 'zzzzzz');
  await page.waitForTimeout(150);
  assert(await page.isVisible('#apps-no-results'), 'no-results message shown');
  await page.fill('#apps-search', '');
  await page.waitForTimeout(150);

  // select three apps, next -> routing
  for (const id of ['spotify', 'discord', 'cs2']) {
    await page.click(`#appvpn-grid .app-tile[data-app="${id}"]`);
    await page.waitForTimeout(150);
  }
  const pressed = await page.$$eval('#appvpn-grid .app-tile[aria-pressed="true"]', (els) => els.map((e) => e.dataset.app));
  assert(pressed.length === 3 && ['spotify', 'discord', 'cs2'].every((x) => pressed.includes(x)), `picked tiles are pressed (${pressed.join(',')})`);
  const badge = (await page.textContent('#appvpn-admin-badge')).trim();
  const elevated = (await page.evaluate(() => window.vpn.getState())).elevated === true;
  assert(elevated || badge === 'بدون دسترسی مدیر', `admin badge reflects elevation (${badge})`);

  await page.click('#apps-next');
  await page.waitForTimeout(500);
  assert(await page.isVisible('#apps-routing'), 'next opens the routing diagram');
  assert(!(await page.isVisible('#apps-picker')), 'picker hidden on routing step');
  const st1 = await page.evaluate(() => window.vpn.getState());
  assert(st1.settings.appVpn.enabled === true, 'appVpn.enabled stored');
  assert(JSON.stringify([...st1.settings.appVpn.apps].sort()) === '["cs2","discord","spotify"]', `appVpn.apps stored (${st1.settings.appVpn.apps.join(',')})`);
  const nodes = await page.$$eval('#apps-app-nodes [data-node="app"]', (els) => els.map((e) => e.dataset.app));
  assert(nodes.length === 3, `3 app nodes rendered (${nodes.join(',')})`);
  const wires = await page.$$eval('#apps-wires path', (els) => els.length);
  assert(wires === 5, `wires drawn to primary + 3 apps + rest (${wires})`);
  const wireBox = await page.locator('#apps-wires').boundingBox();
  assert(!!wireBox && wireBox.width > 100 && wireBox.height > 100, `wire canvas has layout (${wireBox ? `${Math.round(wireBox.width)}x${Math.round(wireBox.height)}` : 'none'})`);

  // custom listbox menu on the VPN entry (primary)
  await page.click('[data-route-select="primary"]');
  await page.waitForTimeout(200);
  assert(await page.isVisible('#apps-route-menu'), 'primary route menu opens');
  assert(await page.evaluate(() => document.getElementById('apps-route-menu').getAttribute('role') === 'listbox'), 'menu has listbox role');
  const optRole = await page.evaluate(() => document.querySelector('#apps-route-menu .route-option').getAttribute('role'));
  assert(optRole === 'option', 'menu options have option role');
  const focused = await page.evaluate(() => document.activeElement && document.activeElement.classList.contains('route-option'));
  assert(focused, 'focus moves into the open menu');
  const menuOpts = await page.$$eval('#apps-route-menu .route-option', (els) => els.map((e) => e.dataset.value));
  console.log('primary options:', menuOpts.join(' | '));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  assert(!(await page.isVisible('#apps-route-menu')), 'Escape closes the menu');
  assert(await page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-route-select') === 'primary'), 'Escape returns focus to trigger');
  await page.click('[data-route-select="primary"]');
  await page.waitForTimeout(150);
  const groupOpt = await page.evaluate(() => {
    const el = document.querySelector('#apps-route-menu .route-option[data-value^="group:"]');
    return el ? el.dataset.value : null;
  });
  assert(!!groupOpt, 'primary menu lists server groups');
  await page.click(`#apps-route-menu .route-option[data-value="${groupOpt}"]`);
  await page.waitForTimeout(350);
  const primaryLabel = (await page.textContent('[data-route-select="primary"] .route-select-label')).trim();
  assert(primaryLabel.length > 0 && primaryLabel !== 'سرور فعال', `primary label reflects group choice (${primaryLabel})`);
  const primaryValue = await page.getAttribute('[data-route-select="primary"]', 'data-value');
  assert(primaryValue === groupOpt, 'primary data-value updated');

  // per-app route: spotify -> direct, discord -> auto
  await page.click('[data-route-select="app"][data-app="spotify"]');
  await page.waitForTimeout(150);
  await page.click('#apps-route-menu .route-option[data-value="direct"]');
  await page.waitForTimeout(350);
  const spoLabel = (await page.textContent('[data-route-select="app"][data-app="spotify"] .route-select-label')).trim();
  assert(spoLabel === 'مستقیم', `spotify shows direct (${spoLabel})`);
  await page.click('[data-route-select="app"][data-app="discord"]');
  await page.waitForTimeout(150);
  await page.click('#apps-route-menu .route-option[data-value="auto"]');
  await page.waitForTimeout(350);

  // rest -> via VPN
  await page.click('[data-route-select="rest"]');
  await page.waitForTimeout(150);
  await page.click('#apps-route-menu .route-option[data-value="proxy"]');
  await page.waitForTimeout(400);
  const restLabel = (await page.textContent('[data-route-select="rest"] .route-select-label')).trim();
  assert(restLabel === 'از طریق VPN', `other apps route shows via VPN (${restLabel})`);
  const st2 = await page.evaluate(() => window.vpn.getState());
  const av2 = st2.settings.appVpn;
  assert(av2.primary === groupOpt, `primary token persisted (${av2.primary})`);
  assert(av2.routes.spotify === 'direct', `spotify direct persisted (${av2.routes.spotify})`);
  assert(av2.routes.discord === 'auto', `discord auto persisted (${av2.routes.discord})`);
  assert(av2.rest === 'proxy', `rest proxy persisted (${av2.rest})`);
  const activeWires = await page.$$eval('#apps-wires path', (els) => els.filter((e) => e.classList.contains('is-active')).length);
  assert(activeWires === 4, `active wires match VPN routes (${activeWires}/5)`);

  // persistence across reload: enabled + apps opens straight on routing
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  await page.waitForSelector('#splash', { state: 'detached', timeout: 8000 }).catch(() => {});
  await page.click('#nav-apps');
  await page.waitForTimeout(450);
  assert(await page.isVisible('#apps-routing'), 'reload reopens on routing step');
  const spoLabel2 = (await page.textContent('[data-route-select="app"][data-app="spotify"] .route-select-label')).trim();
  const restLabel2 = (await page.textContent('[data-route-select="rest"] .route-select-label')).trim();
  assert(spoLabel2 === 'مستقیم' && restLabel2 === 'از طریق VPN', `route labels persist after reload (${spoLabel2} / ${restLabel2})`);

  // non-elevated: connect shows the elevation toast before any tunnel work
  if (!elevated) {
    assert(await page.isVisible('#appvpn-elevate'), 'elevate button offered on routing step');
    await page.click('#apps-connect-best');
    await page.waitForFunction(() => {
      const el = document.querySelector('#toast');
      return el && el.classList.contains('is-visible') && el.classList.contains('toast-error');
    }, null, { timeout: 6000 });
    const toast = (await page.textContent('#toast')).trim();
    assert(/مدیر|administrator/i.test(toast), `elevation toast shown (${toast})`);
    const st3 = await page.evaluate(() => window.vpn.getState());
    assert(st3.status === 'disconnected' || st3.status === 'error', `status consistent after refusal (${st3.status})`);
    assert(st3.settings.appVpn.rest === 'proxy' && st3.settings.appVpn.routes.spotify === 'direct', 'connect attempt kept configured routes');
  }

  // back -> picker keeps the selection
  await page.click('#apps-back');
  await page.waitForTimeout(350);
  assert(await page.isVisible('#apps-picker'), 'back returns to picker');
  const pressed2 = await page.$$eval('#appvpn-grid .app-tile[aria-pressed="true"]', (els) => els.map((e) => e.dataset.app));
  assert(pressed2.length === 3, `picker keeps selection (${pressed2.join(',')})`);

  // empty selection cannot advance
  for (const id of pressed2) {
    await page.click(`#appvpn-grid .app-tile[data-app="${id}"]`);
    await page.waitForTimeout(120);
  }
  await page.click('#apps-next');
  await page.waitForTimeout(250);
  assert(await page.isVisible('#apps-picker'), 'next without a picked app stays on picker');
  assert(await page.isVisible('#apps-empty-hint'), 'empty hint appears after refused next');

  // unknown ids are filtered by main
  const filteredIds = await page.evaluate(async () => {
    const s = await window.vpn.setSettings({ appVpn: { apps: ['discord', 'not-an-app'] } });
    return s.appVpn.apps;
  });
  assert(JSON.stringify(filteredIds) === '["discord"]', `invalid app ids filtered (${JSON.stringify(filteredIds)})`);

  // cleanup: restore previous appVpn and drop seeded profiles
  await page.evaluate(async (av) => {
    await window.vpn.setSettings({
      appVpn: {
        enabled: !!av.enabled,
        apps: av.apps || [],
        routes: av.routes || {},
        primary: av.primary || 'auto',
        rest: av.rest === 'proxy' ? 'proxy' : 'direct'
      }
    });
  }, avBefore);
  for (const id of seededIds) {
    await page.evaluate(async (pid) => window.vpn.removeProfile(pid), id);
  }
  const st4 = await page.evaluate(() => window.vpn.getState());
  const av4 = st4.settings.appVpn;
  assert(av4.enabled === !!avBefore.enabled
    && JSON.stringify([...av4.apps].sort()) === JSON.stringify([...avBefore.apps].sort())
    && av4.primary === (avBefore.primary || 'auto')
    && av4.rest === (avBefore.rest === 'proxy' ? 'proxy' : 'direct'),
    'cleanup restores previous appVpn settings');
  const leftover = st4.profiles.filter((p) => /^AppVpn-E2E/.test(p.name) && seededIds.includes(p.id));
  assert(leftover.length === 0, 'seeded probe profiles removed');

  const realErrors = errors.filter((e) => !/net::ERR|Failed to load resource/.test(e));
  assert(realErrors.length === 0, `no page errors (${realErrors.length})`);
  if (realErrors.length) console.error(realErrors.slice(0, 5).join('\n'));

  await browser.close(); // CDP only: the isolated instance keeps running
  if (failures) {
    console.error(`${failures} PROBE FAILURE(S)`);
    process.exit(1);
  }
  console.log('APPVPN UI PROBE PASSED');
}

main().catch((e) => { console.error(e); process.exit(1); });
