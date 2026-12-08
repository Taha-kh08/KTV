'use strict';

// Validates parsers and generated sing-box configs against the real binary:
//   node tests/test-core.js
// For every supported link type: parse -> build config -> sing-box check.

const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SINGBOX = path.join(ROOT, 'bin', 'sing-box.exe');
const { parseLinks, parseSubscriptionText } = require(path.join(ROOT, 'src', 'parse'));
const { buildConfig } = require(path.join(ROOT, 'src', 'configgen'));
const warp = require(path.join(ROOT, 'src', 'warp'));

let failures = 0;

function assert(cond, label) {
  if (cond) {
    console.log(`PASS: ${label}`);
  } else {
    failures += 1;
    console.error(`FAIL: ${label}`);
  }
}

function realityKey() {
  const out = execFileSync(SINGBOX, ['generate', 'reality-keypair']).toString();
  return {
    pub: /PublicKey:\s*(\S+)/.exec(out)[1],
    priv: /PrivateKey:\s*(\S+)/.exec(out)[1]
  };
}

const keys = realityKey();

const LINKS = {
  vless: `vless://b831381d-6324-4d53-ad4f-8cda48b30811@example.com:443?encryption=none&security=reality&sni=www.microsoft.com&fp=chrome&pbk=${keys.pub}&sid=6ba85179&type=tcp&flow=xtls-rprx-vision#RealityTest`,
  vmess: 'vmess://' + Buffer.from(JSON.stringify({
    v: '2', ps: 'VMessTest', add: 'vm.example.com', port: '443',
    id: 'b831381d-6324-4d53-ad4f-8cda48b30811', aid: '0', scy: 'auto',
    net: 'ws', type: 'none', host: 'cdn.example.com', path: '/ray', tls: 'tls', sni: 'cdn.example.com'
  }), 'utf8').toString('base64'),
  trojan: 'trojan://secretpass@example.com:443?security=tls&sni=example.com&type=ws&path=%2Ftrojan#TrojanTest',
  ss: 'ss://' + Buffer.from('aes-256-gcm:secretpass', 'utf8').toString('base64url') + '@1.2.3.4:8388#SSTest',
  hysteria2: 'hysteria2://secretpass@hy.example.com:443?sni=hy.example.com&insecure=1#Hy2Test',
  vmessUrl: 'vmess://b831381d-6324-4d53-ad4f-8cda48b30811@vm2.example.com:2053?security=tls&sni=vm2.example.com&type=ws&path=%2Fws#VMessUrlTest'
};

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tahavpn-test-'));

try {
  const { profiles, failed } = parseLinks(Object.values(LINKS).join('\n'));
  assert(profiles.length === Object.keys(LINKS).length, `all ${Object.keys(LINKS).length} link types parse (failed=${failed})`);
  assert(failed === 0, 'no parse failures');

  for (const p of profiles) {
    const config = buildConfig(p, { mixedPort: 2080, clashPort: 9090, cachePath: path.join(tmp, 'cache.db') });
    const file = path.join(tmp, `${p.type}-${p.name.replace(/[^\w-]/g, '')}.json`);
    fs.writeFileSync(file, JSON.stringify(config, null, 2), 'utf8');
    try {
      execFileSync(SINGBOX, ['check', '-c', file], { stdio: 'pipe' });
      assert(true, `sing-box check passes for ${p.name}`);
    } catch (err) {
      const stderr = (err.stderr && err.stderr.toString()) || err.message;
      assert(false, `sing-box check passes for ${p.name} -> ${stderr.trim().split('\n')[0]}`);
    }
  }

  // malformed link does not throw, counts as failed
  const bad = parseLinks('not-a-link\nvless://x@1.2.3.4:1?a=b#okish');
  assert(bad.failed === 1, 'invalid link counted as failed');

  // subscription: base64 payload
  const payload = Buffer.from(Object.values(LINKS).join('\n'), 'utf8').toString('base64');
  const sub = parseSubscriptionText(payload);
  assert(sub.profiles.length === Object.keys(LINKS).length && !sub.error, `base64 subscription parses (${sub.profiles.length})`);

  // subscription: plain list
  const plain = parseSubscriptionText(Object.values(LINKS).join('\n'));
  assert(plain.profiles.length === Object.keys(LINKS).length && !plain.error, 'plain subscription parses');

  // subscription: clash yaml rejected with code
  const clash = parseSubscriptionText('proxies:\n  - name: a\n    cipher: aes-128-gcm');
  assert(clash.error === 'clash-unsupported', 'clash yaml rejected with clash-unsupported');

  // config shape sanity
  const cfg = buildConfig(profiles[0], { mixedPort: 2080, clashPort: 9090, cachePath: 'x' });
  assert(cfg.route.final === 'proxy', 'route final is proxy');
  assert(cfg.inbounds[0].listen_port === 2080, 'mixed inbound on 2080');
  assert(Array.isArray(cfg.outbounds) && cfg.outbounds[0].tag === 'proxy', 'proxy outbound first');

  // ---------- Warp (wireguard endpoint) ----------
  const wgOut = execFileSync(SINGBOX, ['generate', 'wg-keypair']).toString();
  const warpProfile = {
    id: warp.WARP_PROFILE_ID,
    type: 'wireguard',
    name: 'WarpTest',
    server: '162.159.193.10',
    server_port: 2408,
    local_address: ['172.16.0.2/32', '2606:4700:110:8888::/128'],
    private_key: /PrivateKey:\s*(\S+)/.exec(wgOut)[1],
    peer_public_key: /PublicKey:\s*(\S+)/.exec(wgOut)[1],
    mtu: 1280,
    subId: null,
    raw: null,
    tls: null,
    transport: null,
    isWarp: true
  };
  const wgCfg = buildConfig(warpProfile, { mixedPort: 2080, clashPort: 9090, cachePath: path.join(tmp, 'warp-cache.db') });
  assert(Array.isArray(wgCfg.endpoints) && wgCfg.endpoints.length === 1 && wgCfg.endpoints[0].tag === 'proxy', 'warp profile builds a wireguard endpoint tagged proxy');
  assert(wgCfg.route.final === 'proxy' && wgCfg.outbounds.every((o) => o.type !== 'wireguard'), 'warp route targets the endpoint, no legacy wireguard outbound');
  const wgFile = path.join(tmp, 'warp.json');
  fs.writeFileSync(wgFile, JSON.stringify(wgCfg, null, 2), 'utf8');
  try {
    execFileSync(SINGBOX, ['check', '-c', wgFile], { stdio: 'pipe' });
    assert(true, 'sing-box check passes for Warp config');
  } catch (err) {
    const stderr = (err.stderr && err.stderr.toString()) || err.message;
    assert(false, `sing-box check passes for Warp config -> ${stderr.trim().split('\n')[0]}`);
  }

  // keypair generation: raw 32-byte keys in base64
  const kp = warp.generateKeyPair();
  assert(/^[A-Za-z0-9+/]{43}=$/.test(kp.privateKey) && /^[A-Za-z0-9+/]{43}=$/.test(kp.publicKey), 'generated warp keys are raw base64 32-byte values');

  // profileFromAccount requires registration data
  let threw = false;
  try { warp.profileFromAccount({ registered: true }); } catch (e) { threw = e.code === 'warp-not-registered'; }
  assert(threw, 'profileFromAccount rejects an unregistered account');
  const fromAcct = warp.profileFromAccount({
    privateKey: kp.privateKey, peerPublicKey: kp.publicKey,
    addressV4: '172.16.0.2', addressV6: '2606:4700:110::/128',
    endpointHost: '162.159.143.174', endpointPort: 2408
  });
  assert(fromAcct.type === 'wireguard' && fromAcct.isWarp === true && fromAcct.server === '162.159.143.174', 'profileFromAccount builds the warp profile');
  // publicWarp never leaks keys
  const pub = warp.publicWarp({ ...fromAcct, registered: true, enabled: true, privateKey: 'secret', peerPublicKey: 'secret' });
  assert(pub.enabled === true && pub.registered === true && JSON.stringify(pub).indexOf('secret') === -1, 'publicWarp exposes no key material');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log(failures === 0 ? 'ALL TESTS PASSED' : `${failures} TEST(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
