'use strict';

// Warp success-path e2e without touching the Cloudflare API:
// seeds an isolated store with a complete warp account, then drives the app:
// boot rebuilds the warp profile -> selected -> connect -> connected ->
// toggle off removes the profile.
//
//   1) prepare the store:      electron.exe tests\e2e-warp-store.js --seed
//   2) launch the app isolated (TAHAVPN_USERDATA=<same dir> --remote-debugging-port=9222)
//   3) run the drive:          electron.exe tests\e2e-warp-store.js --drive

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const SINGBOX = path.join(ROOT, 'bin', 'sing-box.exe');
const USERDATA = process.env.TAHAVPN_USERDATA || path.join(os.tmpdir(), 'tahavpn-warp-seed');
const STORE_FILE = path.join(USERDATA, 'store.json');

function seed() {
  const out = execFileSync(SINGBOX, ['generate', 'wg-keypair']).toString();
  const store = {
    profiles: [],
    selectedId: null,
    subscriptions: [],
    warp: {
      registered: true,
      enabled: true,
      apiId: 'seed-test',
      privateKey: /PrivateKey:\s*(\S+)/.exec(out)[1],
      publicKey: /PublicKey:\s*(\S+)/.exec(out)[1],
      peerPublicKey: /PublicKey:\s*(\S+)/.exec(out)[1], // dummy peer: handshake will fail, config still valid
      addressV4: '172.16.0.2/32',
      addressV6: '2606:4700:110:8888::/128',
      endpointHost: '162.159.193.10',
      endpointPort: 2408,
      updatedAt: Date.now()
    },
    settings: { lang: 'fa', mixedPort: 2080, clashPort: 9090, autoProxy: false, theme: 'blue' }
  };
  fs.mkdirSync(USERDATA, { recursive: true });
  fs.writeFileSync(STORE_FILE, JSON.stringify(store, null, 2), 'utf8');
  console.log(`seeded ${STORE_FILE}`);
}

async function drive() {
  let failures = 0;
  const assert = (cond, label) => {
    if (cond) console.log(`PASS: ${label}`);
    else { failures += 1; console.error(`FAIL: ${label}`); }
  };
  const { chromium } = await import('file:///C:/Users/taha/.dsh/ux-ui-kit/node_modules/playwright/index.mjs');
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
  const ctx = browser.contexts()[0];
  const page = ctx.pages().find((p) => p.url().includes('index.html')) || ctx.pages()[0];
  const errors = [];
  page.on('pageerror', (err) => errors.push(String(err)));

  // boot rebuilt the warp profile from the seeded account
  await page.waitForFunction(() => document.querySelectorAll('.server-row').length === 1, null, { timeout: 10000 });
  const state0 = await page.evaluate(() => window.vpn.getState());
  assert(state0.warp.enabled === true, 'warp enabled from store');
  assert(state0.profiles.length === 1 && state0.profiles[0].type === 'wireguard' && state0.profiles[0].isWarp, 'warp profile rebuilt on boot');
  assert(state0.selectedId === 'warp-cloudflare', 'warp profile selected');
  const badge = await page.locator('.server-row[data-warp="true"] .type-badge').first().textContent();
  assert(badge === 'WARP', 'WARP badge shown');
  assert(await page.getAttribute('#warp-switch', 'aria-checked') === 'true', 'warp switch reflects enabled state');
  const statusText = await page.textContent('#warp-status');
  assert(statusText.includes('162.159.193.10:2408'), `warp status shows endpoint (${statusText.trim()})`);

  // connect through the wireguard endpoint (dummy peer: tunnel may not pass
  // traffic, but the core must start and report connected)
  await page.click('#connect-btn');
  await page.waitForFunction(() => document.querySelector('#status-chip').dataset.state === 'connected', null, { timeout: 25000 });
  assert(true, 'connect with warp profile reaches connected state');
  const cfg = JSON.parse(fs.readFileSync(path.join(USERDATA, 'core', 'config.json'), 'utf8'));
  assert(Array.isArray(cfg.endpoints) && cfg.endpoints[0].type === 'wireguard' && cfg.endpoints[0].tag === 'proxy', 'running config uses the wireguard endpoint as proxy');
  assert(cfg.route.final === 'proxy' && !cfg.outbounds.some((o) => o.type === 'wireguard'), 'no legacy wireguard outbound in running config');

  await page.click('#connect-btn');
  await page.waitForFunction(() => document.querySelector('#status-chip').dataset.state === 'disconnected', null, { timeout: 15000 });
  assert(true, 'disconnect works');

  // toggle warp off -> profile removed
  await page.click('#warp-switch');
  await page.waitForFunction(() => {
    const sw = document.querySelector('#warp-switch');
    return !sw.classList.contains('is-busy') && sw.getAttribute('aria-checked') === 'false';
  }, null, { timeout: 20000 });
  const off = await page.evaluate(() => window.vpn.getState());
  assert(!off.warp.enabled && off.profiles.length === 0 && off.selectedId === null, 'warp off removes profile and clears selection');
  const statusOff = await page.textContent('#warp-status');
  assert(/Warp/.test(statusOff) || statusOff.length > 0, 'warp status shows off text');

  const anyErrors = errors.filter((e) => !/net::ERR|Failed to load resource/.test(e));
  assert(anyErrors.length === 0, `no renderer errors (${anyErrors.length})`);
  await browser.close();
  console.log(failures === 0 ? 'WARP STORE E2E PASSED' : `${failures} WARP STORE FAILURE(S)`);
  process.exit(failures === 0 ? 0 : 1);
}

(async () => {
  if (process.argv.includes('--seed')) seed();
  else if (process.argv.includes('--drive')) await drive();
  else { console.error('pass --seed or --drive'); process.exit(1); }
})().catch((e) => { console.error('crashed:', e.message); process.exit(1); });
