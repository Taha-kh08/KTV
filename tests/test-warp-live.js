'use strict';

// LIVE Warp test: registers with the Cloudflare API, starts sing-box with the
// generated wireguard endpoint, and pushes an HTTP request through the tunnel.
// Needs internet access (and possibly a VPN where Warp is filtered):
//   node tests/test-warp-live.js
// No keys are printed; the account is NOT persisted to the app store.

const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

const ROOT = path.join(__dirname, '..');
const { SingBoxCore } = require(path.join(ROOT, 'src', 'core'));
const { buildConfig } = require(path.join(ROOT, 'src', 'configgen'));
const { registerWarp, profileFromAccount } = require(path.join(ROOT, 'src', 'warp'));

const SINGBOX = path.join(ROOT, 'bin', 'sing-box.exe');
const PROXY_PORT = 2082;

function fetchViaProxy(url) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = http.request({
      host: '127.0.0.1',
      port: PROXY_PORT,
      method: 'GET',
      path: u.href,
      headers: { Host: u.host, 'User-Agent': 'tahavpn-warp-test' },
      timeout: 20000
    }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (d) => { body += d; });
      res.on('end', () => resolve({ status: res.statusCode, body }));
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('timeout')); });
    req.end();
  });
}

async function main() {
  let failures = 0;
  const assert = (cond, label) => {
    if (cond) console.log(`PASS: ${label}`);
    else { failures += 1; console.error(`FAIL: ${label}`); }
  };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tahavpn-warp-'));
  const core = new SingBoxCore(SINGBOX, tmp);
  const logs = [];
  core.on('log', (l) => logs.push(l));
  try {
    console.log('registering with Cloudflare…');
    const acct = await registerWarp();
    assert(acct.registered && acct.privateKey && acct.peerPublicKey, 'registration returned an account');
    console.log(`  endpoint ${acct.endpointHost}:${acct.endpointPort}, v4 ${acct.addressV4}`);

    const profile = profileFromAccount(acct);
    const config = buildConfig(profile, { mixedPort: PROXY_PORT, clashPort: 9092, cachePath: path.join(tmp, 'cache.db') });
    await core.start(config);
    assert(true, 'sing-box started with the warp endpoint');
    const trace = await fetchViaProxy('https://www.cloudflare.com/cdn-cgi/trace');
    const warpLine = (trace.body.match(/warp=(\w+)/) || [])[1];
    console.log(`  trace status=${trace.status} warp=${warpLine || '?'}`);
    assert(trace.status === 200 && warpLine === 'on', 'HTTP request through the tunnel reports warp=on');
  } catch (err) {
    failures += 1;
    console.error('FAIL: warp live test:', err.code || err.message);
    console.error(logs.slice(-8).join('\n'));
  } finally {
    await core.stop();
    if (core.running) { failures += 1; console.error('FAIL: core still running'); }
    else console.log('PASS: core stopped cleanly');
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  console.log(failures === 0 ? 'WARP LIVE TEST PASSED' : `${failures} WARP FAILURE(S)`);
  process.exit(failures === 0 ? 0 : 1);
}

main();
