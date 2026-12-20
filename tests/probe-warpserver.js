'use strict';

// warpserver mode probe: the WireGuard endpoint must detour through the
// user's own server outbound, and sing-box must accept the config.

const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SINGBOX = path.join(ROOT, 'bin', 'sing-box.exe');
const { buildConfig, profileFromManual } = require(path.join(ROOT, 'src', 'configgen'));
const warp = require(path.join(ROOT, 'src', 'warp'));

let failures = 0;
function assert(cond, label) {
  if (cond) console.log(`PASS: ${label}`);
  else { failures += 1; console.error(`FAIL: ${label}`); }
}

async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'warpserver-'));
  const wgOut = execFileSync(SINGBOX, ['generate', 'wg-keypair']).toString();
  const warpProfile = {
    id: warp.WARP_PROFILE_ID,
    type: 'wireguard',
    name: 'Warp',
    server: '162.159.193.10',
    server_port: 2408,
    local_address: ['172.16.0.2/32', '2606:4700:110:8888::/128'],
    private_key: /PrivateKey:\s*(\S+)/.exec(wgOut)[1],
    peer_public_key: /PublicKey:\s*(\S+)/.exec(wgOut)[1],
    mtu: 1280,
    tls: null,
    transport: null,
    isWarp: true
  };
  const up = profileFromManual({
    type: 'vless',
    name: 'my-server',
    server: '203.0.113.10',
    server_port: 443,
    uuid: '11111111-2222-3333-4444-555555555555',
    flow: 'xtls-rprx-vision',
    tls: true
  });

  // 1. detour config: endpoint 'proxy' rides the 'warp-srv' outbound
  const cfg = buildConfig(warpProfile, {
    mixedPort: 2080, clashPort: 9090, cachePath: path.join(tmp, 'cache.db'),
    warpUpstreamProfile: up
  });
  const srv = (cfg.outbounds || []).find((o) => o.tag === 'warp-srv');
  assert(!!srv && srv.type === 'vless', 'upstream outbound tagged warp-srv exists');
  assert(Array.isArray(cfg.endpoints) && cfg.endpoints.length === 1, 'single wireguard endpoint');
  const ep = cfg.endpoints[0];
  assert(ep.tag === 'proxy' && ep.detour === 'warp-srv', `endpoint proxy detours through warp-srv (detour=${ep.detour})`);
  assert(cfg.route.final === 'proxy', 'route final stays proxy');
  const cfgFile = path.join(tmp, 'warpserver.json');
  fs.writeFileSync(cfgFile, JSON.stringify(cfg, null, 2), 'utf8');
  execFileSync(SINGBOX, ['check', '-c', cfgFile]);
  assert(true, 'sing-box check accepts the detour config');

  // 2. a wireguard upstream is ignored (no nested wireguard)
  const cfg2 = buildConfig(warpProfile, {
    mixedPort: 2080, clashPort: 9090, cachePath: path.join(tmp, 'cache2.db'),
    warpUpstreamProfile: warpProfile
  });
  assert(!(cfg2.outbounds || []).some((o) => o.tag === 'warp-srv'), 'wireguard upstream is not used as warp-srv');
  assert(!cfg2.endpoints[0].detour, 'endpoint has no detour when upstream is wireguard');
  const cfgFile2 = path.join(tmp, 'fallback.json');
  fs.writeFileSync(cfgFile2, JSON.stringify(cfg2, null, 2), 'utf8');
  execFileSync(SINGBOX, ['check', '-c', cfgFile2]);
  assert(true, 'sing-box check accepts the fallback config');

  fs.rmSync(tmp, { recursive: true, force: true });
  if (failures) { console.error(`${failures} PROBE FAILURE(S)`); process.exit(1); }
  console.log('WARPSERVER PROBE PASSED');
}

main().catch((e) => { console.error(e); process.exit(1); });
