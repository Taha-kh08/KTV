'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { APP_VPN_APPS, APP_VPN_IDS, APP_VPN_BY_ID, appCatalog, processNamesForRouting } = require('../src/apps');
const {
  normalizeRoute, normalizePrimary, normalizeAppVpn, subscriptionName, routeOptions,
  pickBestProfile, resolveRoute, buildAppVpnRuntime
} = require('../src/approutes');

function profile(id, opts = {}) {
  return {
    id,
    subId: opts.subId === undefined ? 's1' : opts.subId,
    type: opts.type || 'vless',
    name: opts.name || id,
    server: opts.server || '203.0.113.10',
    server_port: opts.port || 443,
    transport: { type: opts.transport || 'ws' },
    tls: { enabled: true, server_name: 'example.com' }
  };
}

test('registry: 26 unique apps with disjoint process lists', () => {
  assert.strictEqual(APP_VPN_APPS.length, 26);
  assert.strictEqual(new Set(APP_VPN_IDS).size, 26);
  const seen = new Map();
  for (const app of APP_VPN_APPS) {
    assert.ok(app.id && app.name, `app ${app.id} has id + name`);
    for (const p of app.processes || []) {
      const key = p.toLowerCase();
      assert.ok(!seen.has(key), `process ${p} duplicated between ${seen.get(key)} and ${app.id}`);
      seen.set(key, app.id);
    }
  }
  for (const list of [APP_VPN_BY_ID.get('youtube'), APP_VPN_BY_ID.get('twitch')]) {
    assert.strictEqual(list.processes.length, 0);
    assert.ok(list.domains.length >= 4);
  }
  const cat = appCatalog();
  assert.strictEqual(cat.length, 26);
  const withIcon = cat.filter((a) => a.icon);
  assert.strictEqual(withIcon.length, 20);
  for (const a of cat.filter((x) => !x.icon)) assert.ok(a.monogram, `${a.id} has a monogram`);
  for (const a of cat) assert.ok(Array.isArray(a.keywords), `${a.id} exposes keywords`);
});

test('processNamesForRouting emits bare + .exe forms once', () => {
  const names = processNamesForRouting(['Discord.exe', 'steamwebhelper']);
  assert.deepStrictEqual(names, ['Discord.exe', 'Discord', 'steamwebhelper', 'steamwebhelper.exe']);
});

test('normalizeRoute / normalizePrimary / normalizeAppVpn', () => {
  assert.strictEqual(normalizeRoute('direct'), 'direct');
  assert.strictEqual(normalizeRoute('auto'), 'auto');
  assert.strictEqual(normalizeRoute('profile:p3'), 'profile:p3');
  assert.strictEqual(normalizeRoute('group:sub::1.2.3.4'), 'group:sub::1.2.3.4');
  assert.strictEqual(normalizeRoute('sub:s1'), 'sub:s1');
  assert.strictEqual(normalizeRoute('bogus'), 'auto');
  assert.strictEqual(normalizeRoute('profile:'), 'auto');
  assert.strictEqual(normalizeRoute(null), 'auto');
  assert.strictEqual(normalizePrimary('direct'), 'auto');
  assert.strictEqual(normalizePrimary('sub:s1'), 'sub:s1');

  const av = normalizeAppVpn({
    enabled: true,
    apps: ['discord', 'discord', 'cs2', 'nope'],
    routes: { discord: 'direct', cs2: 'profile:p3', steam: 'group:x', nope: 'direct' },
    primary: 'direct',
    rest: 'proxy'
  });
  assert.deepStrictEqual(av.apps, ['discord', 'cs2']);
  assert.deepStrictEqual(av.routes, { discord: 'direct', cs2: 'profile:p3' });
  assert.strictEqual(av.primary, 'auto');
  assert.strictEqual(av.rest, 'proxy');
  assert.deepStrictEqual(normalizeAppVpn(null), { enabled: false, apps: [], routes: {}, primary: 'auto', rest: 'direct' });
  assert.strictEqual(normalizeAppVpn({ rest: 'weird' }).rest, 'direct');
});

test('subscriptionName falls back to URL hostname', () => {
  assert.strictEqual(subscriptionName({ name: ' DataForest4 ', url: 'https://x.test/s' }), 'DataForest4');
  assert.strictEqual(subscriptionName({ url: 'https://www.example.net/sub?token=1' }), 'example.net');
  assert.strictEqual(subscriptionName({ url: 'not a url' }), 'not a url');
  assert.strictEqual(subscriptionName(null), '');
});

test('routeOptions exposes groups, subscriptions and profile ids', () => {
  const profiles = [
    profile('p1', { name: 'اروپا', server: '1.1.1.1', transport: 'ws' }),
    profile('p2', { name: 'اروپا', server: '1.1.1.1', transport: 'grpc' }),
    profile('p3', { subId: 's1', name: 'US 1', server: '2.2.2.2' }),
    profile('p4', { subId: 's2', name: 'Manual', server: '3.3.3.3' })
  ];
  const opts = routeOptions({
    profiles,
    subscriptions: [{ id: 's1', url: 'https://sub.test/df' }, { id: 's2', name: 'Backup', url: 'https://b.test' }],
    pins: {}
  });
  assert.strictEqual(opts.groups.length, 3);
  const eu = opts.groups.find((g) => g.label === 'اروپا');
  assert.deepStrictEqual(eu.profileIds, ['p1', 'p2']);
  assert.strictEqual(eu.value, `group:${eu.value.slice('group:'.length)}`);
  assert.ok(eu.value.startsWith('group:'));
  assert.deepStrictEqual(opts.subscriptions, [
    { value: 'sub:s1', label: 'sub.test' },
    { value: 'sub:s2', label: 'Backup' }
  ]);
});

test('resolveRoute handles direct, auto, profile, group and sub', () => {
  const profiles = [
    profile('p1', { name: 'G', server: '1.1.1.1', transport: 'ws' }),
    profile('p2', { name: 'G', server: '1.1.1.1', transport: 'grpc' }),
    profile('p3', { name: 'Solo', server: '2.2.2.2' }),
    profile('p4', { name: 'X', server: '3.3.3.3', transport: 'xhttp' }),
    profile('p5', { subId: 's2', name: 'Manual', server: '4.4.4.4' })
  ];
  const pins = {};
  const g = routeOptions({ profiles, subscriptions: [], pins }).groups.find((x) => x.label === 'G');
  const gkey = g.value;
  const ctx = { profiles, pins, engine: 'singbox', primaryId: 'p3', pings: {} };
  assert.deepStrictEqual(resolveRoute('direct', ctx), { kind: 'direct' });
  assert.deepStrictEqual(resolveRoute('auto', ctx), { kind: 'primary' });
  assert.strictEqual(resolveRoute('profile:p3', ctx).profile.id, 'p3');
  assert.strictEqual(resolveRoute('profile:missing', ctx), null);
  // group: no ping → primary inside group if present, else first runnable variant
  assert.strictEqual(resolveRoute(g.key || gkey, ctx).profile.id, 'p1');
  assert.strictEqual(resolveRoute(g.value, { ...ctx, pings: { p1: 90, p2: 20 } }).profile.id, 'p2');
  // xhttp needs xray: filtered out under singbox
  assert.strictEqual(resolveRoute('group:s1::3.3.3.3', ctx), null);
  assert.strictEqual(resolveRoute('group:s1::3.3.3.3', { ...ctx, engine: 'xray' }).profile.id, 'p4');
  // sub: fastest pinged, else primary in sub, else first
  assert.strictEqual(resolveRoute('sub:s1', { ...ctx, pings: { p3: 90, p1: 15 } }).profile.id, 'p1');
  assert.strictEqual(resolveRoute('sub:s1', { ...ctx, primaryId: 'p3' }).profile.id, 'p3');
  assert.strictEqual(resolveRoute('sub:s2', ctx).profile.id, 'p5');
  assert.strictEqual(resolveRoute('sub:none', ctx), null);
});

test('pickBestProfile reads Maps and objects, ignores nulls', () => {
  const list = [profile('a'), profile('b'), profile('c')];
  assert.strictEqual(pickBestProfile(list, new Map([['a', null], ['b', 50], ['c', 25]])).id, 'c');
  assert.strictEqual(pickBestProfile(list, { a: 10, b: 30, c: NaN }).id, 'a');
  assert.strictEqual(pickBestProfile(list, {}), null);
});

test('buildAppVpnRuntime maps per-app routes onto exits and respects rest mode', () => {
  const profiles = [
    profile('p1', { subId: 's1', name: 'اروپا', server: '1.1.1.1', transport: 'ws' }),
    profile('p2', { subId: 's1', name: 'اروپا', server: '1.1.1.1', transport: 'grpc' }),
    profile('p3', { subId: 's1', name: 'US 1', server: '2.2.2.2' }),
    profile('p4', { subId: 's2', name: 'Manual', server: '3.3.3.3' })
  ];
  const opts = routeOptions({ profiles, subscriptions: [{ id: 's1', name: 'DataForest4', url: 'https://x' }, { id: 's2', url: 'https://y' }], pins: {} });
  const eu = opts.groups.find((g) => g.label === 'اروپا');
  const us = opts.groups.find((g) => g.label === 'US 1');
  const selected = profiles[0];
  const pings = new Map([['p1', 80], ['p2', 30], ['p3', 55], ['p4', 20]]);
  const av = {
    enabled: true,
    apps: ['spotify', 'discord', 'cs2', 'youtube', 'whatsapp', 'steam'],
    routes: {
      spotify: eu.value,
      discord: 'auto',
      cs2: 'profile:p3',
      youtube: 'direct',
      whatsapp: 'group:s1::2.2.2.2',
      steam: us.value
    },
    primary: 'auto',
    rest: 'direct'
  };
  const ctx = { selected, engine: 'singbox', profiles, pins: {}, pings };
  const rt = buildAppVpnRuntime(av, ctx);
  assert.strictEqual(rt.rest, 'direct');
  assert.strictEqual(rt.enabled, true);
  const byApp = Object.fromEntries(rt.rules.map((r) => [r.app, r]));
  // spotify → group اروپا resolves to fastest pinged variant p2 (an extra exit)
  assert.strictEqual(byApp.spotify.tag, 'exit-1');
  const exitTag = Object.fromEntries(rt.exits.map((e) => [e.tag, e.profile.id]));
  assert.strictEqual(exitTag['exit-1'], 'p2');
  assert.ok(byApp.spotify.processes.includes('Spotify.exe'));
  // discord → auto = primary outbound
  assert.strictEqual(byApp.discord.tag, 'proxy');
  assert.ok(byApp.discord.processes.includes('Discord.exe'));
  // cs2 → exact profile p3 becomes the second extra exit
  assert.strictEqual(byApp.cs2.tag, 'exit-2');
  assert.deepStrictEqual(rt.exits.map((e) => [e.tag, e.profile.id]), [['exit-1', 'p2'], ['exit-2', 'p3']]);
  // youtube direct: omitted when rest is direct
  assert.strictEqual(byApp.youtube, undefined);
  // whatsapp group US 1 resolves to pinged p3 → same exit as cs2 (tag dedupe by profile)
  assert.strictEqual(byApp.whatsapp.tag, 'exit-2');
  // steam group US 1 also exit-2; no duplicate exits
  assert.strictEqual(byApp.steam.tag, 'exit-2');
  assert.strictEqual(rt.exits.length, 2);
  // domain app rule carries domains and no processes
  const ytAv = { ...av, apps: ['youtube'], routes: { youtube: 'auto' }, rest: 'proxy' };
  const ytRt = buildAppVpnRuntime(ytAv, ctx);
  assert.strictEqual(ytRt.rules[0].app, 'youtube');
  assert.ok(ytRt.rules[0].domains.includes('youtube.com'));
  assert.deepStrictEqual(ytRt.rules[0].processes, []);
  assert.strictEqual(ytRt.rest, 'proxy');
  // rest proxy + direct app emits a direct rule
  const mix = buildAppVpnRuntime({
    enabled: true, apps: ['discord', 'youtube'], routes: { discord: 'direct', youtube: 'direct' },
    primary: 'auto', rest: 'proxy'
  }, ctx);
  assert.deepStrictEqual(mix.rules.map((r) => [r.app, r.tag]).sort(), [['discord', 'direct'], ['youtube', 'direct']]);
  assert.strictEqual(mix.exits.length, 0);
  // unresolvable target falls back to primary
  const fb = buildAppVpnRuntime({
    enabled: true, apps: ['discord'], routes: { discord: 'profile:missing' }, primary: 'auto', rest: 'direct'
  }, ctx);
  assert.strictEqual(fb.rules[0].tag, 'proxy');
  assert.strictEqual(fb.exits.length, 0);
  // disabled / empty selected → null
  assert.strictEqual(buildAppVpnRuntime({ ...av, enabled: false }, ctx), null);
  assert.strictEqual(buildAppVpnRuntime(av, { ...ctx, selected: null }), null);
  void us;
});
