'use strict';
// Decisive wireguard tunnel test: real curl traffic through the mixed port
// (not the clash latency probe, which may not cover endpoints).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { buildConfig } = require(path.join(__dirname, '..', 'src', 'configgen'));
const { SingBoxCore } = require(path.join(__dirname, '..', 'src', 'core'));
const { registerWarp, profileFromAccount, nodeTransport } = require(path.join(__dirname, '..', 'src', 'warp'));

const ROOT = path.join(__dirname, '..');
const SINGBOX = path.join(ROOT, 'bin', 'sing-box.exe');

function curl(proxyPort, timeoutMs) {
  try {
    return execFileSync('curl.exe',
      ['-s', '--max-time', String(Math.round(timeoutMs / 1000)), '-x', `http://127.0.0.1:${proxyPort}`,
       'https://www.cloudflare.com/cdn-cgi/trace'],
      { timeout: timeoutMs, encoding: 'utf8', windowsHide: true });
  } catch { return null; }
}

// baseline: direct internet (no proxy)
const direct = curl(1, 1) === null ? null : null; // placeholder
let directTrace = null;
try {
  directTrace = execFileSync('curl.exe', ['-s', '--max-time', '15', 'https://www.cloudflare.com/cdn-cgi/trace'], { encoding: 'utf8', timeout: 16000, windowsHide: true });
} catch { /* offline */ }
console.log('direct internet:', directTrace ? `OK (warp=${(new RegExp('warp=(\\S+)').exec(directTrace) || [])[1]})` : 'DEAD');

async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tahavpn-wg-'));
  const account = await registerWarp({ transports: [nodeTransport] });
  const profile = profileFromAccount(account);
  console.log('endpoint from registration:', `${profile.server}:${profile.server_port}`);
  for (const port of [443, 8443, 9080, 4500, 8854]) {
    const core = new SingBoxCore(SINGBOX, path.join(tmp, 'core'));
    profile.server_port = port;
    try {
      const config = buildConfig(profile, { mixedPort: 2081, clashPort: 9097, cachePath: path.join(tmp, 'w.db') });
      await core.start(config);
      // handshake needs a beat; try curl twice
      let trace = null;
      for (let i = 0; i < 2 && !trace; i++) {
        await new Promise((r) => setTimeout(r, 3000));
        trace = curl(2081, 25000);
      }
      if (trace) {
        const warp = (new RegExp('warp=(\\S+)').exec(trace) || [])[1];
        const loc = (new RegExp('loc=(\\S+)').exec(trace) || [])[1];
        console.log(`PASS: port ${port} carries traffic (warp=${warp}, loc=${loc})`);
        fs.writeFileSync(path.join(__dirname, 'wg-live-port.txt'), String(port));
        await core.stop();
        process.exit(0);
      }
      console.log(`... port ${port}: no traffic through mixed`);
    } catch (e) {
      console.log(`... port ${port}: core error ${e.message}`);
    }
    try { await core.stop(); } catch { /* noop */ }
  }
  console.log('RESULT: all wireguard ports dead (curl-verified)');
  process.exit(1);
}
main().catch((e) => { console.error('crashed:', e); process.exit(2); });
