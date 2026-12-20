'use strict';
// Verifies the new data-volume sub-labels, the measured server line, and the
// completed/reset state machine of the Speedtest view, over CDP end-to-end.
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

  await page.waitForSelector('#nav-speedtest', { timeout: 8000 });
  await page.click('#nav-speedtest');
  await page.waitForFunction(() => !document.querySelector('#view-speedtest').hidden, null, { timeout: 4000 });
  assert(true, 'speedtest view opens');

  // NOTE: the board deliberately retains the last result until a new test
  // starts, so we do NOT assert a "fresh" state here. The reset-on-start
  // assertions below are the real contract.

  // run a real direct test through the app IPC
  await page.click('#speedtest-start');
  const freshAfterStart = await page.waitForFunction(() => {
    const btn = document.querySelector('#speedtest-start');
    if (!btn.disabled) return null;
    return {
      srvHidden: document.querySelector('#speedtest-server').hidden,
      downVol: document.querySelector('#speedtest-down-vol').textContent,
      upVol: document.querySelector('#speedtest-up-vol').textContent,
      complete: document.querySelector('#speedtest-gauge').dataset.complete || null
    };
  }, null, { timeout: 4000 }).then((h) => h.jsonValue()).catch(() => null);
  assert(freshAfterStart && freshAfterStart.srvHidden === true, 'server line cleared on start');
  assert(freshAfterStart && freshAfterStart.downVol === '' && freshAfterStart.upVol === '', 'volume labels cleared on start');
  assert(freshAfterStart && freshAfterStart.complete == null, 'complete state cleared on start');

  const done = await page.waitForFunction(() => {
    const btn = document.querySelector('#speedtest-start');
    const q = (id) => document.querySelector(id);
    const unitOf = (id) => q(id).closest('.st-numrow').querySelector('.st-unit').textContent;
    const down = q('#speedtest-down').textContent;
    const up = q('#speedtest-up').textContent;
    const downVol = q('#speedtest-down-vol').textContent;
    const srv = q('#speedtest-server');
    return (!btn.disabled && /^\d/.test(down) && /^\d/.test(up)
      && unitOf('#speedtest-down') === 'Mbps' && unitOf('#speedtest-up') === 'Mbps' && unitOf('#speedtest-ping') === 'ms'
      && downVol && !srv.hidden)
      ? { down, up, downVol, srvText: srv.textContent, complete: q('#speedtest-gauge').dataset.complete }
      : null;
  }, null, { timeout: 45000 }).then((h) => h.jsonValue()).catch(() => null);
  assert(done !== null, `real direct test completed (${done ? `${done.down} / ${done.up}` : 'timeout'})`);
  if (!done) {
    await browser.close();
    console.log(`${failures} FAILURE(S)`);
    process.exit(1);
  }

  assert(/MB|GB/i.test(done.downVol), `download volume shown (${done.downVol})`);
  assert(done.srvText.length > 0, 'server line populated');
  assert(done.complete === 'true', 'gauge marked complete on finish');

  // the final big value must count up to the real result (wait for the
  // count-up animation to settle instead of reading mid-animation)
  const downNum = parseFloat(String(done.down).replace(/ Mbps/, ''));
  const counted = await page.waitForFunction((target) => {
    const v = document.querySelector('#speedtest-value').textContent;
    const n = parseFloat(v);
    return Number.isFinite(n) && Math.abs(n - target) < 0.5 ? n : null;
  }, downNum, { timeout: 3000 }).then((h) => h.jsonValue()).catch(() => null);
  assert(counted !== null && Math.abs(counted - downNum) < 0.5, `final value counted to result (${counted == null ? 'stale/timed out' : counted})`);

  const realErrors = errors.filter((e) => !/net::ERR|Failed to load resource/.test(e));
  assert(realErrors.length === 0, `no renderer errors (${realErrors.length})`);
  if (realErrors.length) console.error(realErrors.slice(0, 5).join('\n'));

  await browser.close();
  console.log(failures === 0 ? 'SPEEDTEST FEATURES VERIFICATION PASSED' : `${failures} FAILURE(S)`);
  process.exit(failures === 0 ? 0 : 1);
}
main().catch((e) => { console.error('crashed:', e.message); process.exit(1); });
