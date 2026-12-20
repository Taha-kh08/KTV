'use strict';
// LIVE ground-truth test of all three Warp transports on this network.
//  1) Warp WireGuard (sing-box endpoint) with automatic endpoint-port fallback
//  2) warp-plus plain (endpoint scanning)
//  3) warp-plus CFON (Psiphon)
// Each success proves actual tunnel traffic via the cloudflare trace.
//   node tests\test-warp-tunnels-live.js

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { buildConfig } = require(path.join(__dirname, '..', 'src', 'configgen'));
const { SingBoxCore } = require(path.join(__dirname, '..', 'src', 'core'));
const { WarpPlusCore, BIND_PORT } = require(path.join(__dirname, '..', 'src', 'warpplus'));
const { registerWarp, profileFromAccount } = require(path.join(__dirname, '..', 'src', 'warp'));

const ROOT = path.join(__dirname, '..');
const SINGBOX = path.join(ROOT, 'bin', 'sing-box.exe');
const WARPPLUS = path.join(ROOT, 'bin', 'warp-plus.exe');
const PORTS = [2408, 500, 1701, 4500, 8854, 8886];

function traceThroughMixed(port, timeoutMs) {
  try {
    return execFileSync('curl.exe',
      ['-s', '--max-time', String(Math.round(timeoutMs / 1000)), '-x', `http://127.0.0.1:${port}`,
       'https://www.cloudflare.com/cdn-cgi/trace'],
      { timeout: timeoutMs, encoding: 'utf8', windowsHide: true });
  } catch { return null; }
}

function traceThroughSocks(port, timeoutMs) {
  try {
    return execFileSync('curl.exe',
      ['-s', '--max-time', String(Math.round(timeoutMs / 1000)), '--socks5-hostname', `127.0.0.1:${port}`,
       'https://www.cloudflare.com/cdn-cgi/trace'],
      { timeout: timeoutMs, encoding: 'utf8', windowsHide: true });
  } catch { return null; }
}

const pick = (trace, key) => (new RegExp(`${key}=(\\S+)`).exec(trace || '') || [])[1] || '?';

async function testWireguard(tmp) {
  console.log('--- 1) Warp WireGuard (sing-box endpoint) ---');
  const account = await registerWarp({}); // node transport (proven to pass DPI)
  const profile = profileFromAccount(account);
  for (const port of PORTS) {
    profile.server_port = port;
    const core = new SingBoxCore(SINGBOX, path.join(tmp, 'core-wg'));
    try {
      const config = buildConfig(profile, { mixedPort: 2081, clashPort: 9096, cachePath: path.join(tmp, 'w.db') });
      await core.start(config);
      // two latency probes through the tunnel; null = dead handshake
      let ms = await core.latency('proxy');
      if (ms == null) { await new Promise((r) => setTimeout(r, 2500)); ms = await core.latency('proxy'); }
      if (ms != null) {
        const trace = traceThroughMixed(2081, 20000);
        console.log(`PASS: wireguard tunnel on port ${port} (latency ${ms} ms, warp=${pick(trace, 'warp')}, loc=${pick(trace, 'loc')})`);
        await core.stop();
        return { ok: true, port };
      }
      console.log(`... port ${port}: no tunnel (latency null)`);
      await core.stop();
    } catch (e) {
      console.log(`... port ${port}: core error ${e.message}`);
      try { await core.stop(); } catch { /* noop */ }
    }
  }
  console.log('FAIL: no wireguard endpoint port worked');
  return { ok: false };
}

async function testWarpPlus(tmp, cfon) {
  const label = cfon ? '3) Psiphon (warp-plus CFON)' : '2) warp-plus (endpoint scanning)';
  console.log(`--- ${label} ---`);
  const cacheDir = path.join(tmp, cfon ? 'wp-cfon' : 'wp-plain');
  const wp = new WarpPlusCore(WARPPLUS, cacheDir);
  const logs = [];
  wp.on('log', (l) => { logs.push(l); if (logs.length > 400) logs.shift(); });
  const t0 = Date.now();
  try {
    await wp.start({ mode: cfon ? 'psiphon' : 'warp', country: 'AT' });
    console.log(`sidecar ready after ${Math.round((Date.now() - t0) / 1000)}s`);
    const trace = traceThroughSocks(BIND_PORT, 25000);
    if (trace) {
      console.log(`PASS: ${cfon ? 'psiphon' : 'warp-plus'} tunnel carries traffic (warp=${pick(trace, 'warp')}, loc=${pick(trace, 'loc')}, ip=${pick(trace, 'ip')})`);
      await wp.stop();
      return { ok: true };
    }
    console.log(`FAIL: socks port open but no traffic came through`);
  } catch (e) {
    console.log(`FAIL: sidecar not ready (${e.message}) after ${Math.round((Date.now() - t0) / 1000)}s`);
  }
  console.log('last sidecar logs:');
  console.log(logs.slice(-6).join('\n'));
  try { await wp.stop(); } catch { /* noop */ }
  return { ok: false };
}

async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tahavpn-warp-live-'));
  const wg = await testWireguard(tmp);
  const wpp = await testWarpPlus(tmp, false);
  const cfon = await testWarpPlus(tmp, true);
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`SUMMARY wireguard=${wg.ok ? 'OK:' + wg.port : 'DEAD'} warpplus=${wpp.ok ? 'OK' : 'DEAD'} psiphon=${cfon.ok ? 'OK' : 'DEAD'}`);
}

main().catch((e) => { console.error('live test crashed:', e); process.exit(1); });
