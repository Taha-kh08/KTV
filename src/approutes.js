'use strict';

// Per-app routing model.
//
// Every picked app has one route token stored in settings.appVpn.routes:
//   direct        -> never routed (default direct exit)
//   auto          -> the connection's primary server (the selected profile)
//   profile:<id>  -> one exact saved profile
//   group:<key>   -> a server group (profile "name", e.g. "Europe")
//   sub:<id>      -> any server of one subscription, the fastest pinged one
//
// buildAppVpnRuntime resolves the tokens into sing-box rule entries:
//   { enabled, apps, rules: [{ app, tag, processes, domains }], exits: [{ tag, profile }] }
// where tag 'proxy' is the primary outbound and exits are extra outbounds.

const { APP_VPN_APPS, APP_VPN_IDS, APP_VPN_BY_ID } = require('./apps');
const { groups, choose } = require('./groups');
const { engineCore } = require('./modes');

const ROUTE_PREFIXES = ['profile:', 'group:', 'sub:'];

function normalizeRoute(value) {
  const v = typeof value === 'string' ? value.trim() : '';
  if (v === 'direct' || v === 'auto') return v;
  for (const prefix of ROUTE_PREFIXES) {
    if (v.startsWith(prefix) && v.length > prefix.length) return v;
  }
  return 'auto';
}

function normalizePrimary(value) {
  const token = normalizeRoute(value);
  return token === 'direct' ? 'auto' : token;
}

function normalizeAppVpn(av) {
  const src = av && typeof av === 'object' ? av : {};
  const apps = Array.isArray(src.apps)
    ? [...new Set(src.apps)].filter((a) => APP_VPN_IDS.includes(a))
    : [];
  const srcRoutes = src.routes && typeof src.routes === 'object' ? src.routes : {};
  const routes = {};
  for (const id of apps) routes[id] = normalizeRoute(srcRoutes[id]);
  return {
    enabled: src.enabled === true,
    apps,
    routes,
    primary: normalizePrimary(src.primary),
    rest: src.rest === 'proxy' ? 'proxy' : 'direct'
  };
}

function subscriptionName(sub) {
  if (!sub) return '';
  if (typeof sub.name === 'string' && sub.name.trim()) return sub.name.trim();
  const raw = String(sub.url || '').trim();
  try {
    const host = new URL(raw).hostname.replace(/^www\./i, '');
    return host || raw.slice(0, 40);
  } catch {
    return raw.slice(0, 40) || 'subscription';
  }
}

// Options the Apps routing screen offers in each app's exit dropdown.
function routeOptions({ profiles, subscriptions, pins } = {}) {
  const list = groups(profiles || [], pins || {});
  return {
    groups: list.map((g) => ({
      value: `group:${g.key}`,
      label: g.name || g.address,
      subId: (g.variants[0] && g.variants[0].subId) || null,
      profileIds: g.variants.map((v) => v.id)
    })),
    subscriptions: (subscriptions || []).map((s) => ({
      value: `sub:${s.id}`,
      label: subscriptionName(s)
    }))
  };
}

// Lowest non-null ping; accepts a Map (main's pings) or a plain object.
function pickBestProfile(profiles, pings) {
  let best = null;
  let bestMs = Infinity;
  for (const profile of profiles || []) {
    const ms = pings instanceof Map ? pings.get(profile.id) : (pings || {})[profile.id];
    if (typeof ms !== 'number' || !Number.isFinite(ms)) continue;
    if (ms < bestMs) {
      bestMs = ms;
      best = profile;
    }
  }
  return best;
}

function pingOf(pings, id) {
  const ms = pings instanceof Map ? pings.get(id) : (pings || {})[id];
  return typeof ms === 'number' && Number.isFinite(ms) ? ms : null;
}

function fastest(profiles, pings) {
  let best = null;
  let bestMs = Infinity;
  for (const p of profiles || []) {
    const ms = pingOf(pings, p.id);
    if (ms != null && ms < bestMs) {
      bestMs = ms;
      best = p;
    }
  }
  return best;
}

function runnable(profiles, engine) {
  return (profiles || []).filter((p) => engineCore(p, engine) !== null);
}

// Resolve one route token. Returns { kind: 'direct' } | { kind: 'profile', profile }
// or null when a profile-targeted route cannot be honoured (caller falls back
// to the primary server so the app still gets a working tunnel).
function resolveRoute(route, ctx = {}) {
  const token = normalizeRoute(route);
  if (token === 'direct') return { kind: 'direct' };
  if (token === 'auto') return { kind: 'primary' };
  const engine = ctx.engine || 'singbox';
  const profiles = runnable(ctx.profiles, engine);
  const primaryId = ctx.primaryId || null;
  const primary = profiles.find((p) => p.id === primaryId) || null;

  if (token.startsWith('profile:')) {
    const id = token.slice('profile:'.length);
    const p = profiles.find((x) => x.id === id);
    return p ? { kind: 'profile', profile: p } : null;
  }

  if (token.startsWith('group:')) {
    const key = token.slice('group:'.length);
    const group = groups(ctx.profiles || [], ctx.pins || {}).find((g) => g.key === key);
    if (!group) return null;
    const allowed = group.variants.filter((v) => engineCore(v, engine) !== null);
    if (!allowed.length) return null;
    const pinned = choose(group, ctx.pins || {}, engine, []);
    const pinnedProfile = pinned ? allowed.find((v) => v.id === pinned) : null;
    const byPing = fastest(allowed, ctx.pings);
    if (!pinnedProfile && byPing) return { kind: 'profile', profile: byPing };
    if (pinnedProfile) return { kind: 'profile', profile: pinnedProfile };
    const primaryInGroup = primary ? allowed.find((v) => v.id === primary.id) : null;
    return { kind: 'profile', profile: primaryInGroup || allowed[0] };
  }

  if (token.startsWith('sub:')) {
    const id = token.slice('sub:'.length);
    const allowed = profiles.filter((p) => p.subId === id);
    if (!allowed.length) return null;
    const byPing = fastest(allowed, ctx.pings);
    if (byPing) return { kind: 'profile', profile: byPing };
    const primaryInSub = primary ? allowed.find((p) => p.id === primary.id) : null;
    return { kind: 'profile', profile: primaryInSub || allowed[0] };
  }

  return { kind: 'primary' };
}

// Build the configgen payload for per-app routing. `selected` is the
// connection's primary profile (already chosen by pickVariant).
function buildAppVpnRuntime(av, ctx = {}) {
  const norm = normalizeAppVpn(av);
  const selected = ctx.selected || null;
  if (!norm.enabled || !norm.apps.length || !selected) return null;
  const engine = ctx.engine || 'singbox';
  const rules = [];
  const exits = [];
  const rest = norm.rest === 'proxy' ? 'proxy' : 'direct';
  const tagByProfile = new Map([[selected.id, 'proxy']]);
  let seq = 0;
  for (const appId of norm.apps) {
    const app = APP_VPN_BY_ID.get(appId);
    if (!app) continue;
    const token = norm.routes[appId] || 'auto';
    const processes = Array.isArray(app.processes) ? app.processes.slice() : [];
    const domains = Array.isArray(app.domains) ? app.domains.slice() : [];
    if (token === 'direct') {
      // only matters when everything else rides the tunnel
      if (rest === 'proxy') rules.push({ app: appId, tag: 'direct', processes, domains });
      continue;
    }
    const resolved = resolveRoute(token, {
      profiles: ctx.profiles,
      pins: ctx.pins,
      pings: ctx.pings,
      engine,
      primaryId: selected.id
    });
    if (resolved && resolved.kind === 'direct') continue;
    // an unresolvable explicit target falls back to the primary outbound
    const profile = resolved && resolved.profile ? resolved.profile : selected;
    let tag = tagByProfile.get(profile.id);
    if (!tag) {
      seq += 1;
      tag = `exit-${seq}`;
      tagByProfile.set(profile.id, tag);
      exits.push({ tag, profile });
    }
    rules.push({ app: appId, tag, processes, domains });
  }
  return { enabled: true, apps: norm.apps.slice(), rules, exits, rest };
}

module.exports = {
  normalizeRoute,
  normalizePrimary,
  normalizeAppVpn,
  subscriptionName,
  routeOptions,
  pickBestProfile,
  resolveRoute,
  buildAppVpnRuntime
};
