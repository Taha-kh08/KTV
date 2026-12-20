'use strict';
// Verifies the new Speedtest view over CDP: sidebar item, markup, i18n,
// direct run end-to-end through the real IPC, and the VPN-mode disable rule.
let failures = 0;
const assert = (c, l) => { console.log((c ? 'PASS: ' : 'FAIL: ') + l); if (!c) failures++; };

async function main() {
  const { chromium } = await import('file:///C:/Users/taha/.dsh/ux-ui-kit/node_modules/playwright/index.mjs');
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
  const ctx = browser.contexts()[0];
  const page = ctx.pages().find((p) => p.url().includes('index.html')) || ctx.pages()[0];
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  // sidebar item exists
  await page.waitForSelector('#nav-speedtest', { timeout: 8000 });
  assert(true, 'speedtest sidebar item present');

  // navigate
  await page.click('#nav-speedtest');
  await page.waitForFunction(() => !document.querySelector('#view-speedtest').hidden, null, { timeout: 4000 });
  assert(true, 'speedtest view opens');

  // static pieces + i18n
  const staticOk = await page.evaluate(() => {
    const mode = document.querySelector('#speedtest-mode');
    const tiles = ['#speedtest-ping', '#speedtest-down', '#speedtest-up'].every((s) => !!document.querySelector(s));
    const gauge = !!document.querySelector('#gauge-fill') && !!document.querySelector('#speedtest-value');
    const startLabel = document.querySelector('#speedtest-status').textContent;
    return { mode: !!mode, tiles, gauge, knob: !!document.querySelector('#gauge-knob'), startLabel };
  });
  assert(staticOk.tiles && staticOk.gauge, 'gauge + result tiles present');
  assert(staticOk.knob, 'sweep arc + tip knob present');
  assert(staticOk.mode, 'mode selector present');
  assert(staticOk.startLabel.length > 0, `start button labelled (${staticOk.startLabel})`);

  // disconnected => VPN mode must be disabled, and its reason is shown
  const around = await page.evaluate(async () => ({
    vpnDisabled: document.querySelector('#speedtest-mode [data-value="vpn"]').disabled,
    status: (await window.vpn.getState()).status,
    hint: document.querySelector('#speedtest-mode-hint').textContent
  }));
  if (around.status === 'disconnected') {
    assert(around.vpnDisabled === true, 'VPN mode disabled while disconnected');
    assert(around.hint.length > 0, 'hint shown while disconnected');
  } else {
    assert(around.vpnDisabled === false, `VPN mode enabled while connected (${around.status})`);
  }

  // run a real direct speed test through the app IPC
  await page.click('#speedtest-start');
  await page.waitForFunction(() => {
    const btn = document.querySelector('#speedtest-start');
    return btn.disabled;
  }, null, { timeout: 4000 });
  const result = await page.waitForFunction(() => {
    const btn = document.querySelector('#speedtest-start');
    const q = (id) => document.querySelector(id);
    const unitOf = (id) => q(id).closest('.st-numrow').querySelector('.st-unit').textContent;
    const down = q('#speedtest-down').textContent;
    const up = q('#speedtest-up').textContent;
    const ping = q('#speedtest-ping').textContent;
    const v = q('#speedtest-value').textContent;
    return (!btn.disabled && /^\d/.test(down) && /^\d/.test(up) && /^\d/.test(ping)
      && unitOf('#speedtest-down') === 'Mbps' && unitOf('#speedtest-up') === 'Mbps' && unitOf('#speedtest-ping') === 'ms')
      ? { down, up, ping, v } : null;
  }, null, { timeout: 45000 }).then((h) => h.jsonValue()).catch(() => null);
  assert(result !== null, `real direct speed test completed (${result ? `${result.down} Mbps / ${result.up} Mbps, ping ${result.ping} ms` : 'timeout'})`);

  const realErrors = errors.filter((e) => !/net::ERR|Failed to load resource/.test(e));
  assert(realErrors.length === 0, `no renderer errors (${realErrors.length})`);
  if (realErrors.length) console.error(realErrors.slice(0, 5).join('\n'));

  await browser.close();
  console.log(failures === 0 ? 'SPEEDTEST UI VERIFICATION PASSED' : `${failures} FAILURE(S)`);
  process.exit(failures === 0 ? 0 : 1);
}
main().catch((e) => { console.error('crashed:', e.message); process.exit(1); });
