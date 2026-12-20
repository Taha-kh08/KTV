'use strict';
// Targeted e2e probe for the upload/download bug reports:
//  1) core:traffic events reaching the renderer + DOM stats updating
//  2) backup export/import IPC (native dialogs closed with ESC)
// Requires an isolated instance already running:
//   TAHAVPN_USERDATA=%TEMP%\tahavpn-e2e electron.exe . --remote-debugging-port=9223
const CDP_PORT = process.argv[2] || '9223';

let failures = 0;
function assert(cond, label) {
  if (cond) console.log(`PASS: ${label}`);
  else { failures += 1; console.error(`FAIL: ${label}`); }
}

async function main() {
  const { chromium } = await import('file:///C:/Users/taha/.dsh/ux-ui-kit/node_modules/playwright/index.mjs');
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${CDP_PORT}`);
  const ctx = browser.contexts()[0];
  const page = ctx.pages().find((p) => p.url().includes('index.html')) || ctx.pages()[0];
  const errors = [];
  page.on('pageerror', (err) => errors.push(String(err)));

  // --- 1) traffic stream ---
  const trafficProbe = await page.evaluate(async (ssLink) => {
    const st = await window.vpn.getState();
    let profile = st.profiles.find((p) => p.type === 'shadowsocks');
    if (!profile) {
      const r = await window.vpn.addLinks(ssLink);
      if (!r.added) return { ok: false, why: 'addLinks failed' };
      profile = (await window.vpn.getState()).profiles.find((p) => p.type === 'shadowsocks');
    }
    await window.vpn.selectProfile(profile.id);
    let trafficEvents = 0;
    const off = window.vpn.onTraffic(() => { trafficEvents++; });
    await window.vpn.connect();
    await new Promise((r) => setTimeout(r, 4500));
    const up = document.querySelector('#stat-up').textContent;
    const down = document.querySelector('#stat-down').textContent;
    const lat = document.querySelector('#stat-latency').textContent;
    const status = (await window.vpn.getState()).status;
    await window.vpn.disconnect();
    off();
    return { ok: true, trafficEvents, up, down, lat, status };
  }, process.env.E2E_SS_LINK || '');
  console.log('traffic probe:', JSON.stringify(trafficProbe));
  assert(trafficProbe.ok === true, 'connect flow works');
  assert(trafficProbe.trafficEvents >= 3, `core:traffic events reach renderer (${trafficProbe.trafficEvents} in 4.5s)`);
  assert(/\d/.test(trafficProbe.up || ''), `#stat-up shows values (${trafficProbe.up})`);

  // --- 2) backup export: dialog appears, ESC cancels, IPC resolves ---
  spawnEsc('export');
  const exportResult = await page.evaluate(() => Promise.race([
    window.vpn.exportBackup().then((r) => JSON.stringify(r)).catch((e) => 'THREW:' + (e && e.message)),
    new Promise((r) => setTimeout(() => r('TIMEOUT:8s'), 8000))
  ]));
  console.log('exportBackup:', exportResult);
  assert(!exportResult.startsWith('TIMEOUT'), 'exportBackup IPC resolves (no hang)');
  assert(!exportResult.startsWith('THREW'), 'exportBackup does not throw');

  spawnEsc('import');
  const importResult = await page.evaluate(() => Promise.race([
    window.vpn.importBackup().then((r) => JSON.stringify(r)).catch((e) => 'THREW:' + (e && e.message)),
    new Promise((r) => setTimeout(() => r('TIMEOUT:8s'), 8000))
  ]));
  console.log('importBackup:', importResult);
  assert(!importResult.startsWith('TIMEOUT'), 'importBackup IPC resolves (no hang)');
  assert(!importResult.startsWith('THREW'), 'importBackup does not throw');

  const anyErrors = errors.filter((e) => !/net::ERR|Failed to load resource/.test(e));
  assert(anyErrors.length === 0, `no renderer errors (${anyErrors.length})`);
  if (anyErrors.length) console.error(anyErrors.slice(0, 5).join('\n'));

  await browser.close();
  console.log(failures === 0 ? 'PROBE ALL PASSED' : `${failures} PROBE FAILURE(S)`);
  process.exit(failures === 0 ? 0 : 1);
}

// find the native dialog window and close it with ESC after a short delay
function spawnEsc(label) {
  setTimeout(() => {
    try {
      const { execFileSync } = require('child_process');
      const ps = `
Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public class WinEnum {
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc cb, IntPtr lp);
  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lp);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr hWnd, StringBuilder sb, int max);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern IntPtr PostMessage(IntPtr hWnd, uint msg, IntPtr wp, IntPtr lp);
}
"@
$found = @()
[WinEnum]::EnumWindows({ param($h, $l)
  if ([WinEnum]::IsWindowVisible($h)) {
    $sb = New-Object System.Text.StringBuilder 256
    [void][WinEnum]::GetWindowText($h, $sb, 256)
    $t = $sb.ToString()
    if ($t -like '*backup*') { Write-Output ("WIN:" + $t); $script:found += $h }
  }
  return $true
}, [IntPtr]::Zero) | Out-Null
foreach ($h in $script:found) { [void][WinEnum]::PostMessage($h, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero) }
Write-Output ("CLOSED:" + $script:found.Count)`;
      execFileSync('powershell.exe', ['-NoProfile', '-Command', ps], { timeout: 15000, stdio: ['ignore', 'pipe', 'ignore'] })
        .toString().split('\n').map((l) => l.trim()).filter(Boolean)
        .forEach((l) => console.log(`[${label}] ${l}`));
    } catch (e) { console.log(`[${label}] esc failed: ${e.message.split('\n')[0]}`); }
  }, 1500);
}

main().catch((err) => { console.error('PROBE crashed:', err.message); process.exit(1); });
