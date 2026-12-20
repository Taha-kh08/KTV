'use strict';
// Live validation of the Psiphon (warp-plus) path:
//  1. configgen builds a sing-box config with the psiphon socks outbound -> sing-box check
//  2. the warp-plus sidecar starts, its SOCKS5 port opens, and a request
//     through it reaches Cloudflare's trace endpoint (proves tunneling works).
//   node tests\test-psiphon-live.js

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { buildConfig } = require(path.join(__dirname, '..', 'src', 'configgen'));
const { WarpPlusCore, BIND_PORT } = require(path.join(__dirname, '..', 'src', 'warpplus'));

const ROOT = path.join(__dirname, '..');
const SINGBOX = path.join(ROOT, 'bin', 'sing-box.exe');
const WARPPLUS = path.join(ROOT, 'bin', 'warp-plus.exe');

let failures = 0;
const assert = (cond, label) => {
  if (cond) console.log(`PASS: ${label}`);
  else { failures += 1; console.error(`FAIL: ${label}`); }
};

function curlThroughSocks(url, timeoutMs) {
  try {
    const out = execFileSync(
      'curl.exe',
      ['-s', '--max-time', String(Math.round(timeoutMs / 1000)), '--socks5-hostname', `127.0.0.1:${BIND_PORT}`, url],
      { timeout: timeoutMs, encoding: 'utf8', windowsHide: true }
    );
    return out;
  } catch {
    return null;
  }
}

async function main() {
  // 1) sing-box accepts the psiphon-mode config
  const warpProfile = {
    id: 'warp-cloudflare', type: 'wireguard', name: 'Warp (Cloudflare)',
    server: '162.159.193.10', server_port: 2408,
    local_address: ['172.16.0.2/32'], private_key: 'a'.repeat(43) + '=',
    peer_public_key: 'b'.repeat(43) + '=', mtu: 1280, isWarp: true
  };
  const config = buildConfig(warpProfile, { psiphonSocksPort: BIND_PORT });
  const socksOut = (config.outbounds || []).find((o) => o.tag === 'proxy');
  assert(socksOut && socksOut.type === 'socks' && socksOut.server_port === BIND_PORT, 'psiphon config dials the warp-plus socks port');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tahavpn-psiphon-'));
  const cfgPath = path.join(tmp, 'config.json');
  fs.writeFileSync(cfgPath, JSON.stringify(config, null, 2), 'utf8');
  try {
    execFileSync(SINGBOX, ['check', '-c', cfgPath], { stdio: 'pipe' });
    assert(true, 'sing-box check accepts the psiphon-mode config');
  } catch (e) {
    assert(false, `sing-box check rejects psiphon config: ${(e.stderr || e.message || '').toString().slice(0, 200)}`);
  }

  // 2) live sidecar + tunnel check (network dependent)
  const wp = new WarpPlusCore(WARPPLUS, path.join(tmp, 'cache'));
  const logs = [];
  wp.on('log', (l) => logs.push(l));
  let started = false;
  try {
    started = await wp.start({ country: 'AT' });
  } catch (e) {
    console.log('sidecar start error:', e.message);
  }
  if (started) {
    assert(true, 'warp-plus sidecar ready (socks port open)');
    // give the psiphon handshake a moment, then try a trace through the tunnel
    let trace = null;
    for (let i = 0; i < 4 && !trace; i++) {
      await new Promise((r) => setTimeout(r, 5000));
      trace = curlThroughSocks('https://www.cloudflare.com/cdn-cgi/trace', 20000);
    }
    if (trace) {
      const loc = (/loc=(\S+)/.exec(trace) || [])[1] || '?';
      const warp = (/warp=(\S+)/.exec(trace) || [])[1] || '?';
      assert(true, `tunnel carries traffic (loc=${loc} warp=${warp})`);
    } else {
      assert(false, 'no traffic through the psiphon tunnel (network may be blocking; see logs)');
      console.log('--- last sidecar logs ---');
      console.log(logs.slice(-8).join('\n'));
    }
    await wp.stop();
    assert(!wp.running, 'warp-plus stopped cleanly');
  } else {
    assert(false, 'warp-plus sidecar did not get ready in time');
    console.log('--- last sidecar logs ---');
    console.log(logs.slice(-8).join('\n'));
  }

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(failures === 0 ? 'PSIPHON LIVE TESTS PASSED' : `${failures} PSIPHON FAILURE(S)`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => { console.error('psiphon test crashed:', e.message); process.exit(1); });
