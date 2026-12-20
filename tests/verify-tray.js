'use strict';
// Focused close-to-tray verification over CDP against the detached instance.
let failures = 0;
const assert = (c, l) => { console.log((c ? 'PASS: ' : 'FAIL: ') + l); if (!c) failures++; };

async function main() {
  const { chromium } = await import('file:///C:/Users/taha/.dsh/ux-ui-kit/node_modules/playwright/index.mjs');
  const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
  const ctx = browser.contexts()[0];
  const page = ctx.pages().find((p) => p.url().includes('index.html')) || ctx.pages()[0];
  await page.waitForSelector('#splash', { state: 'detached', timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(200);

  // 1) closeToTray must be on by default
  const st = await page.evaluate(() => window.vpn.getState());
  assert(st.settings.closeToTray === true, `closeToTray is enabled (${st.settings.closeToTray})`);

  // 2) log capture: make sure tray creation did not fail
  const trayErr = await page.evaluate(() => {
    // read the log panel; emptied by log-clear, so just check no "tray: failed" text persisted
    return document.querySelector('#log-lines').textContent.includes('tray: failed');
  });
  assert(trayErr === false, 'no tray creation failure in logs');

  // 3) close the window like the X button does. NOTE: renderer window.close()
  //    destroys the webContents directly (bypassing the close handler), so we
  //    drive the real path: win.close() in main via the test hook.
  await page.evaluate(() => window.vpn.debugCloseWindow());
  await new Promise((r) => setTimeout(r, 1500));

  // 4) the page target must still exist (window hidden, not destroyed)
  let pageAlive = true;
  try { await page.evaluate(() => 1 + 1); } catch { pageAlive = false; }
  assert(pageAlive, 'renderer survives window close (window hidden, not destroyed)');

  // 5) trigger the second-instance path: relaunch same instance -> show window again
  const { spawn } = await import('node:child_process');
  const child = spawn('D:\\code app taha\\vpn\\node_modules\\electron\\dist\\electron.exe',
    ['.', '--remote-debugging-port=9222'], {
      cwd: 'D:\\code app taha\\vpn',
      env: { ...process.env, TAHAVPN_USERDATA: require('os').tmpdir() + '\\tahavpn-e2e', ELECTRON_RUN_AS_NODE: '' },
      stdio: 'ignore', detached: true
    });
  child.unref();
  await new Promise((r) => setTimeout(r, 2500));

  // the original page should now be visible again
  const vis = await page.evaluate(() => document.visibilityState).catch(() => 'gone');
  assert(vis === 'visible', `window re-shown via second-instance (visibility=${vis})`);

  await browser.close();
  console.log(failures === 0 ? 'TRAY TEST ALL PASSED' : `${failures} TRAY FAILURE(S)`);
  process.exit(failures === 0 ? 0 : 1);
}
main().catch((e) => { console.error('tray test crashed:', e.message); process.exit(1); });
