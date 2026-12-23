'use strict';

// Per-app VPN config probe (new routing model): TUN inbound + per-app
// process/domain rules with multiple exits, rest direct/proxy, warpserver
// detour and sidecar sock setups — every emitted config must pass sing-box
// check. Run: node tests/test-appvpn.js

const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SINGBOX = path.join(ROOT, 'bin', 'sing-box.exe');
const { buildConfig, profileFromManual } = require(path.join(ROOT, 'src', 'configgen'));
const { APP_VPN_APPS, APP_VPN_IDS, processNamesForRouting, appCatalog } = require(path.join(ROOT, 'src', 'apps'));
const { normalizeAppVpn, routeOptions, buildAppVpnRuntime } = require(path.join(ROOT, 'src', 'approutes'));

let failures = 0;
function assert(cond, label) {
  if (cond) console.log(`PASS: ${label}`);
  else { failures += 1; console.error(`FAIL: ${label}`); }
}

function writeCheck(cfg, tmp, name) {
  const f = path.join(tmp, name);
  fs.writeFileSync(f, JSON.stringify(cfg, null, 2), 'utf8');
  let out = '';
  try {
    out = execFileSync(SINGBOX, ['check', '-c', f], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    throw new Error(`sing-box check failed for ${name}: ${e.stderr || e.stdout || e.message}`);
  }
  return String(out || '');
}

function vless(name, server, extra = {}) {
  return profileFromManual({
    type: 'vless', name, server, server_port: extra.port || 443,
    uuid: '11111111-2222-3333-4444-555555555555', tls: true
  });
}

function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'appvpn-'));

  // ---- registry ----
  assert(APP_VPN_APPS.length === 26, `registry has 26 apps (${APP_VPN_APPS.length})`);
  assert(new Set(APP_VPN_IDS).size === APP_VPN_IDS.length, 'app ids unique');
  const seen = new Map();
  let overlap = null;
  for (const app of APP_VPN_APPS) {
    for (const proc of app.processes || []) {
      const k = proc.toLowerCase();
      if (seen.has(k)) overlap = `${k}: ${seen.get(k)} / ${app.id}`;
      seen.set(k, app.id);
    }
  }
  assert(!overlap, `process lists are disjoint across the registry${overlap ? ` (${overlap})` : ''}`);
  assert(APP_VPN_APPS.every((a) => (a.processes && a.processes.length) || (a.domains && a.domains.length)),
    'every app has a routing target (processes or domains)');
  const yt = APP_VPN_APPS.find((a) => a.id === 'youtube');
  const tw = APP_VPN_APPS.find((a) => a.id === 'twitch');
  assert(yt.domains.includes('youtube.com') && yt.processes.length === 0, 'YouTube routes by domain only');
  assert(tw.domains.includes('twitch.tv') && tw.processes.length === 0, 'Twitch routes by domain only');
  assert(appCatalog().every((a) => Array.isArray(a.keywords) && a.keywords.length > 0), 'catalog ships search keywords');
  const names = processNamesForRouting(['Discord.exe']);
  assert(names.includes('Discord.exe') && names.includes('Discord'), 'process names include .exe and bare form');

  // ---- profiles: two subscriptions + one manual, several servers ----
  const euA = { ...vless('اروپا', '198.51.100.10'), id: 'eu-ws', subId: 's1', transport: { type: 'ws', path: '/ws', host: 'eu.example.com' } };
  const euB = { ...vless('اروپا', '198.51.100.10'), id: 'eu-grpc', subId: 's1', transport: { type: 'grpc', service_name: 'grpc' } };
  const us = { ...vless('US 1', '198.51.100.20'), id: 'us-1', subId: 's1', transport: { type: 'ws', path: '/us' } };
  const de = { ...vless('DE 1', '198.51.100.30'), id: 'de-1', subId: 's2', transport: { type: 'ws', path: '/de' } };
  const manual = { ...vless('Manual', '203.0.113.50'), id: 'manual', subId: null, transport: { type: 'ws', path: '/m' } };
  const warpProfile = {
    id: 'warp-cloudflare', subId: null, type: 'wireguard', name: 'Warp (Cloudflare)',
    server: '162.159.193.10', server_port: 2408,
    local_address: ['172.16.0.2/32', '2606:4700:110:8888::/128'],
    private_key: 'kJIbOiTVHbfrg2VnT4sLGpPexDmbCw4iFb7RBdTQOmk=',
    peer_public_key: 'bmXOC+F1FxEMF9dyiK2H5/1SUtzH0JuVo51h2wSfVOs=',
    mtu: 1280, tls: null, transport: null, isWarp: true
  };
  const profiles = [euA, euB, us, de, manual, warpProfile];
  const subscriptions = [
    { id: 's1', url: 'https://sub.example.com/dataforest', name: 'DataForest4', addedAt: 1, count: 3 },
    { id: 's2', url: 'https://other.example.org/sub', addedAt: 1, count: 1 }
  ];
  const pins = {};
  const options = routeOptions({ profiles, subscriptions, pins });
  const euGroup = options.groups.find((g) => g.label === 'اروپا');
  const usGroup = options.groups.find((g) => g.label === 'US 1');
  const deGroup = options.groups.find((g) => g.label === 'DE 1');
  const warpGroup = options.groups.find((g) => g.label === 'Warp (Cloudflare)');
  assert(!!euGroup && euGroup.value === 'group:s1::198.51.100.10', `Europe group key (${euGroup && euGroup.value})`);
  assert(!!euGroup && euGroup.profileIds.length === 2, 'group lists both transport variants');
  assert(options.subscriptions.some((s) => s.value === 'sub:s1' && s.label === 'DataForest4'), 'subscription label kept');
  assert(options.subscriptions.some((s) => s.value === 'sub:s2' && s.label === 'other.example.org'), 'subscription label falls back to host');

  // ---- round-trip normalization ----
  const norm = normalizeAppVpn({
    enabled: true,
    apps: ['discord', 'spotify', 'youtube', 'nope', 'discord'],
    routes: { discord: euGroup.value, spotify: 'direct', youtube: 'sub:s1', nope: 'direct' },
    primary: 'sub:s1',
    rest: 'proxy'
  });
  assert(norm.apps.join(',') === 'discord,spotify,youtube', `normalize filters apps (${norm.apps.join(',')})`);
  assert(norm.primary === 'sub:s1' && norm.rest === 'proxy', 'primary + rest survive normalization');
  assert(!('nope' in norm.routes), 'routes for unpicked apps dropped');

  // ---- 1. multi-exit runtime + rest direct ----
  const av = {
    enabled: true,
    apps: ['discord', 'spotify', 'cs2', 'youtube', 'steam'],
    routes: {
      discord: euGroup.value,   // group → fastest pinged variant (eu-ws 21ms) = same as selected
      spotify: usGroup.value,   // other server → exit-1
      cs2: 'profile:de-1',      // exact profile → exit-2
      youtube: 'direct',        // ignored when rest is direct
      steam: warpGroup.value    // wireguard profile → endpoint exit-3
    },
    primary: 'auto',
    rest: 'direct'
  };
  const pings = new Map([['eu-ws', 21], ['eu-grpc', 70], ['us-1', 48], ['de-1', 30], ['manual', 90]]);
  const selected = euA;
  const runtime = buildAppVpnRuntime(av, { selected, engine: 'singbox', profiles, pins, pings });
  assert(!!runtime && runtime.rules.length === 4, `runtime has 4 routed apps (${runtime && runtime.rules.length})`);
  assert(runtime.exits.length === 3, `three extra exits (${runtime.exits.length})`);
  assert(runtime.rules.find((r) => r.app === 'spotify').tag === 'exit-1', 'spotify routed to US exit-1');
  assert(runtime.rules.find((r) => r.app === 'cs2').tag === 'exit-2', 'cs2 routed to DE exit-2');
  assert(runtime.rules.find((r) => r.app === 'steam').tag === 'exit-3', 'steam routed to Warp exit-3');
  assert(runtime.rules.find((r) => r.app === 'discord').tag === 'proxy', 'discord stays on the primary outbound');

  const cfg = buildConfig(selected, {
    mixedPort: 2080, clashPort: 9090, cachePath: path.join(tmp, 'c.db'), appVpn: runtime
  });
  const tun = cfg.inbounds.find((i) => i.type === 'tun');
  assert(!!tun && tun.auto_route === true, 'tun inbound present with auto_route');
  assert(tun && tun.stack === 'gvisor', `tun uses gvisor stack (${tun && tun.stack})`);
  assert(cfg.inbounds.some((i) => i.type === 'mixed'), 'mixed inbound kept for tools');
  assert(cfg.route.final === 'direct', 'final route is direct');
  assert(cfg.dns.final === 'local', 'DNS final is local');
  const outTags = cfg.outbounds.map((o) => o.tag);
  const epTags = (cfg.endpoints || []).map((e) => e.tag);
  assert(outTags.includes('proxy') && outTags.includes('exit-1') && outTags.includes('exit-2'), 'vless exits emitted as outbounds');
  assert(epTags.includes('exit-3'), `wireguard exit emitted as endpoint (${epTags.join(',')})`);
  assert(cfg.endpoints.find((e) => e.tag === 'exit-3').type === 'wireguard', 'exit-3 endpoint is wireguard');
  const ruleOf = (app) => cfg.route.rules.find((r) => Array.isArray(r.process_name) && r.outbound === runtime.rules.find((x) => x.app === app).tag
    && r.process_name.some((n) => (APP_VPN_APPS.find((a) => a.id === app).processes[0].toLowerCase().replace(/\.exe$/, '')) === n.toLowerCase().replace(/\.exe$/, '')));
  assert(!!ruleOf('discord') && ruleOf('discord').outbound === 'proxy', 'discord process rule → proxy');
  assert(!!ruleOf('spotify') && ruleOf('spotify').outbound === 'exit-1', 'spotify process rule → exit-1');
  assert(!!ruleOf('cs2') && ruleOf('cs2').outbound === 'exit-2', 'cs2 process rule → exit-2');
  assert(!!ruleOf('steam') && ruleOf('steam').outbound === 'exit-3', 'steam process rule → exit-3');
  const spoRule = ruleOf('spotify');
  assert(spoRule.process_name.includes('Spotify.exe') && spoRule.process_name.includes('Spotify'), 'process rule has .exe + bare names');
  assert(!cfg.route.rules.some((r) => r.outbound === 'direct'), 'rest=direct emits no explicit direct app rules');
  assert(cfg.dns.servers.some((s) => s.tag === 'remote-exit-1' && s.detour === 'exit-1'), 'DNS server for exit-1 detours through it');
  assert(cfg.dns.servers.some((s) => s.tag === 'remote-exit-2' && s.detour === 'exit-2'), 'DNS server for exit-2 detours through it');
  assert(cfg.dns.servers.some((s) => s.tag === 'remote-exit-3' && s.detour === 'exit-3'), 'DNS server for exit-3 detours through it');
  const dnsSpo = (cfg.dns.rules || []).find((r) => (r.process_name || []).some((n) => /^spotify(\.exe)?$/i.test(n)));
  assert(!!dnsSpo && dnsSpo.server === 'remote-exit-1', 'spotify DNS goes through exit-1 resolver');
  const dnsSteam = (cfg.dns.rules || []).find((r) => (r.process_name || []).some((n) => /^steam(\.exe)?$/i.test(n)));
  assert(!!dnsSteam && dnsSteam.server === 'remote-exit-3', 'steam DNS goes through endpoint exit-3 resolver');
  writeCheck(cfg, tmp, 'multi-exit-rest-direct.json');
  assert(true, 'sing-box check accepts multi-exit per-app config (vless + wireguard exits)');

  // ---- 2. rest proxy + explicit direct apps + website domains ----
  const av2 = {
    enabled: true,
    apps: ['discord', 'youtube', 'twitch'],
    routes: { discord: 'direct', youtube: euGroup.value, twitch: 'sub:s2' },
    primary: 'sub:s1',
    rest: 'proxy'
  };
  const runtime2 = buildAppVpnRuntime(av2, { selected, engine: 'singbox', profiles, pins, pings: new Map([['eu-grpc', 12], ['de-1', 44]]) });
  assert(runtime2.rest === 'proxy', 'runtime carries rest=proxy');
  assert(runtime2.rules.find((r) => r.app === 'discord').tag === 'direct', 'discord explicitly direct');
  assert(runtime2.rules.find((r) => r.app === 'youtube').tag === 'exit-1', 'youtube routed via eu-grpc exit-1');
  const deExit = runtime2.rules.find((r) => r.app === 'twitch').tag;
  assert(deExit !== 'proxy' && runtime2.exits.some((e) => e.tag === deExit && e.profile.id === 'de-1'), 'twitch → fastest in s2 (de-1)');
  const cfg2 = buildConfig(selected, {
    mixedPort: 2080, clashPort: 9090, cachePath: path.join(tmp, 'c2.db'), appVpn: runtime2
  });
  assert(cfg2.route.final === 'proxy', 'rest=proxy makes final route proxy');
  assert(cfg2.dns.final === 'remote', 'rest=proxy makes DNS final remote');
  const discRule = cfg2.route.rules.find((r) => r.outbound === 'direct' && Array.isArray(r.process_name));
  assert(!!discRule && discRule.process_name.some((n) => /^discord(\.exe)?$/i.test(n)), 'discord direct rule targets direct outbound');
  const ytRule = cfg2.route.rules.find((r) => r.outbound === 'exit-1' && Array.isArray(r.domain_suffix));
  assert(!!ytRule && ytRule.domain_suffix.includes('youtube.com') && ytRule.domain_suffix.includes('googlevideo.com'),
    'youtube domain rule → exit-1');
  const ytDns = (cfg2.dns.rules || []).find((r) => (r.domain_suffix || []).includes('youtube.com'));
  assert(!!ytDns && ytDns.server === 'remote-exit-1', 'youtube DNS → exit-1 resolver');
  const discDns = (cfg2.dns.rules || []).find((r) => (r.process_name || []).some((n) => /^discord(\.exe)?$/i.test(n)));
  assert(!!discDns && discDns.server === 'local', 'direct app DNS → local resolver');
  writeCheck(cfg2, tmp, 'multi-exit-rest-proxy.json');
  assert(true, 'sing-box check accepts rest=proxy config with direct + domain rules');

  // ---- 3. warpserver detour upstream + per-app exits + rest direct ----
  const warpRuntime = buildAppVpnRuntime({
    enabled: true, apps: ['discord', 'youtube'],
    routes: { discord: euGroup.value, youtube: 'sub:s2' }, primary: 'auto', rest: 'direct'
  }, { selected: warpProfile, engine: 'singbox', profiles: profiles.filter((p) => p.id !== 'warp-cloudflare'), pins, pings: new Map([['de-1', 33]]) });
  const cfg3 = buildConfig(warpProfile, {
    mixedPort: 2080, clashPort: 9090, cachePath: path.join(tmp, 'c3.db'),
    warpUpstreamProfile: vless('upstream', '203.0.113.77'),
    appVpn: warpRuntime
  });
  const epProxy = (cfg3.endpoints || []).find((e) => e.tag === 'proxy');
  assert(!!epProxy && epProxy.detour === 'warp-srv', 'primary wireguard endpoint keeps warpserver detour');
  assert(cfg3.outbounds.some((o) => o.tag === 'warp-srv'), 'warp-srv upstream outbound present');
  assert(cfg3.outbounds.some((o) => o.tag === 'exit-1'), 'extra vless exit present alongside warpserver');
  assert(cfg3.route.rules.some((r) => r.outbound === 'exit-1' && Array.isArray(r.process_name)), 'discord routed to extra exit over warpserver');
  const warpYtTag = warpRuntime.rules.find((r) => r.app === 'youtube').tag;
  assert(warpYtTag === 'exit-2' && warpRuntime.exits.some((e) => e.tag === warpYtTag && e.profile.id === 'de-1'),
    'youtube routed to the fastest s2 server as exit-2 over warpserver');
  assert(cfg3.route.rules.some((r) => r.outbound === warpYtTag && (r.domain_suffix || []).includes('youtube.com')),
    'youtube routed over warpserver');
  assert(cfg3.route.final === 'direct', 'final stays direct over detour');
  writeCheck(cfg3, tmp, 'warpserver-appvpn.json');
  assert(true, 'sing-box check accepts warpserver + per-app exits');

  // ---- 4. sidecar socks + per-app ----
  const cfg4 = buildConfig(warpProfile, {
    mixedPort: 2080, clashPort: 9090, cachePath: path.join(tmp, 'c4.db'),
    psiphonSocksPort: 8086,
    appVpn: buildAppVpnRuntime({
      enabled: true, apps: ['epic', 'youtube'],
      routes: { epic: 'direct', youtube: 'auto' }, primary: 'auto', rest: 'proxy'
    }, { selected: warpProfile, engine: 'singbox', profiles, pins, pings: new Map() })
  });
  const socks = (cfg4.outbounds || []).find((o) => o.tag === 'proxy');
  assert(!!socks && socks.type === 'socks' && socks.server_port === 8086, 'sidecar socks outbound kept as primary');
  assert(cfg4.route.final === 'proxy', 'sidecar + rest proxy final is proxy');
  writeCheck(cfg4, tmp, 'sidecar-appvpn.json');
  assert(true, 'sing-box check accepts sidecar + per-app config');

  // ---- 5. legacy { processes } payload still accepted ----
  const legacy = buildConfig(manual, {
    mixedPort: 2080, clashPort: 9090, cachePath: path.join(tmp, 'c5.db'),
    appVpn: { enabled: true, apps: ['discord'], processes: ['Discord.exe'] }
  });
  assert(legacy.route.rules.some((r) => r.outbound === 'proxy' && (r.process_name || []).includes('Discord.exe')), 'legacy processes shape routed to proxy');
  writeCheck(legacy, tmp, 'legacy-appvpn.json');
  assert(true, 'sing-box check accepts legacy per-app payload');

  // ---- 6. no appVpn: old shape untouched ----
  const plainCfg = buildConfig(manual, { mixedPort: 2080, clashPort: 9090, cachePath: path.join(tmp, 'c6.db') });
  assert(!plainCfg.inbounds.some((i) => i.type === 'tun'), 'no tun inbound without appVpn');
  assert(plainCfg.route.final === 'proxy' && !plainCfg.route.rules.some((r) => r.process_name), 'normal mode untouched');

  // clean up temp
  fs.rmSync(tmp, { recursive: true, force: true });
  if (failures) { console.error(`${failures} TEST FAILURE(S)`); process.exit(1); }
  console.log('APPVPN TESTS PASSED');
}

main();
