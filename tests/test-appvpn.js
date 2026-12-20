'use strict';

// Per-app VPN config probe: TUN inbound + process_name rules, direct final,
// and sing-box acceptance — for plain, warpserver-detour and sidecar setups.

const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SINGBOX = path.join(ROOT, 'bin', 'sing-box.exe');
const { buildConfig, profileFromManual, endpointFromWireguard } = require(path.join(ROOT, 'src', 'configgen'));
const { processesForApps } = require(path.join(ROOT, 'src', 'apps'));

let failures = 0;
function assert(cond, label) {
  if (cond) console.log(`PASS: ${label}`);
  else { failures += 1; console.error(`FAIL: ${label}`); }
}

function writeCheck(cfg, tmp, name) {
  const f = path.join(tmp, name);
  fs.writeFileSync(f, JSON.stringify(cfg, null, 2), 'utf8');
  execFileSync(SINGBOX, ['check', '-c', f]);
}

async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'appvpn-'));

  // registry: browsers dedupe across youtube/twitch
  const onlyDiscord = processesForApps(['discord']);
  assert(onlyDiscord.join(',') === 'discord.exe', `discord processes (${onlyDiscord.join(',')})`);
  const ytTw = processesForApps(['youtube', 'twitch']);
  const browsers = ytTw.filter((p) => /chrome|edge|firefox|brave|opera|vivaldi|yandex/i.test(p));
  assert(browsers.length === 7 && ytTw.length === 7, `browser list deduped (${ytTw.length} processes)`);
  const all = processesForApps(['discord', 'youtube', 'twitch', 'steam', 'riot', 'epic']);
  assert(new Set(all.map((p) => p.toLowerCase())).size === all.length, 'no duplicate processes across all apps');

  const up = profileFromManual({
    type: 'vless', name: 'srv', server: '203.0.113.10', server_port: 443,
    uuid: '11111111-2222-3333-4444-555555555555', flow: 'xtls-rprx-vision', tls: true
  });
  const plain = { ...up, id: 'plain-1' };

  // 1. plain profile + per-app: tun inbound, process rule, direct final
  const cfg = buildConfig(plain, {
    mixedPort: 2080, clashPort: 9090, cachePath: path.join(tmp, 'c.db'),
    appVpn: { enabled: true, apps: ['discord', 'steam'], processes: processesForApps(['discord', 'steam']) }
  });
  const tun = cfg.inbounds.find((i) => i.type === 'tun');
  assert(!!tun && tun.auto_route === true, 'tun inbound present with auto_route');
  assert(tun && tun.stack === 'gvisor', `tun uses gvisor stack (process routing on Windows) — ${tun.stack}`);
  assert(cfg.inbounds.some((i) => i.type === 'mixed'), 'mixed inbound kept for tools');
  const rule = cfg.route.rules.find((r) => Array.isArray(r.process_name));
  assert(!!rule && rule.outbound === 'proxy', 'process_name rule targets proxy');
  // both the bare base name AND the .exe form are emitted (Windows convention)
  assert(rule.process_name.includes('discord.exe') && rule.process_name.includes('discord'),
    `process rule covers .exe + bare names (${(rule ? rule.process_name : []).join(',')})`);
  assert(rule.process_name.includes('steamwebhelper') && rule.process_name.includes('steamwebhelper.exe'),
    'steam helper processes included in both forms');
  assert(cfg.route.final === 'direct', 'final route is direct (everything else stays out of the VPN)');
  assert(cfg.dns.final === 'local', 'dns falls back to the real network resolver in per-app mode');
  // selected apps' DNS rides the tunnel too (sites resolve through the proxy)
  const dnsRule = (cfg.dns.rules || []).find((r) => Array.isArray(r.process_name));
  assert(!!dnsRule && dnsRule.server === 'remote', 'picked apps DNS routed to remote over tunnel');
  writeCheck(cfg, tmp, 'plain-appvpn.json');
  assert(true, 'sing-box check accepts plain + per-app config');

  // 2. warpserver detour + per-app: endpoint detours AND tun routes by process
  const warpProfile = {
    id: 'warp-cloudflare', type: 'wireguard', name: 'Warp',
    server: '162.159.193.10', server_port: 2408,
    local_address: ['172.16.0.2/32', '2606:4700:110:8888::/128'],
    private_key: 'kJIbOiTVHbfrg2VnT4sLGpPexDmbCw4iFb7RBdTQOmk=',
    peer_public_key: 'bmXOC+F1FxEMF9dyiK2H5/1SUtzH0JuVo51h2wSfVOs=',
    mtu: 1280, tls: null, transport: null, isWarp: true
  };
  const cfg2 = buildConfig(warpProfile, {
    mixedPort: 2080, clashPort: 9090, cachePath: path.join(tmp, 'c2.db'),
    warpUpstreamProfile: up,
    appVpn: { enabled: true, apps: ['youtube'], processes: processesForApps(['youtube']) }
  });
  const ep2 = (cfg2.endpoints || [])[0];
  assert(!!ep2 && ep2.detour === 'warp-srv', 'warpserver detour survives per-app mode');
  const rule2 = cfg2.route.rules.find((r) => Array.isArray(r.process_name));
  assert(!!rule2 && rule2.outbound === 'proxy', 'browser process rule present over detour');
  assert(cfg2.route.final === 'direct', 'final stays direct over detour');
  writeCheck(cfg2, tmp, 'warpserver-appvpn.json');
  assert(true, 'sing-box check accepts warpserver + per-app config');

  // 3. sidecar (socks) + per-app
  const cfg3 = buildConfig(warpProfile, {
    mixedPort: 2080, clashPort: 9090, cachePath: path.join(tmp, 'c3.db'),
    psiphonSocksPort: 8086,
    appVpn: { enabled: true, apps: ['epic'], processes: processesForApps(['epic']) }
  });
  const socks = (cfg3.outbounds || []).find((o) => o.tag === 'proxy');
  assert(!!socks && socks.type === 'socks' && socks.server_port === 8086, 'sidecar socks outbound kept in per-app mode');
  writeCheck(cfg3, tmp, 'sidecar-appvpn.json');
  assert(true, 'sing-box check accepts sidecar + per-app config');

  // 4. no appVpn in settings: exact old shape (regression guard)
  const cfg4 = buildConfig(plain, { mixedPort: 2080, clashPort: 9090, cachePath: path.join(tmp, 'c4.db') });
  assert(!cfg4.inbounds.some((i) => i.type === 'tun'), 'no tun inbound without appVpn');
  assert(cfg4.route.final === 'proxy' && !cfg4.route.rules.some((r) => r.process_name), 'normal mode untouched');

  fs.rmSync(tmp, { recursive: true, force: true });
  if (failures) { console.error(`${failures} TEST FAILURE(S)`); process.exit(1); }
  console.log('APPVPN TESTS PASSED');
}

main().catch((e) => { console.error(e); process.exit(1); });
