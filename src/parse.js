'use strict';

// Parse share links (vless:// vmess:// trojan:// ss:// hysteria2://) and
// subscription payloads into normalized profiles consumed by configgen.

const crypto = require('crypto');

const SUPPORTED_SCHEMES = ['vless', 'vmess', 'trojan', 'ss', 'hysteria2', 'hy2'];

function newId() {
  return crypto.randomUUID();
}

function b64decode(input) {
  if (input == null) return null;
  let s = String(input).trim().replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  try {
    const out = Buffer.from(s, 'base64').toString('utf8');
    if (out.includes('\uFFFD')) return null;
    return out;
  } catch {
    return null;
  }
}

function safeUrl(link) {
  try {
    return new URL(link);
  } catch {
    return null;
  }
}

// Percent-decoding must never abort a whole link parse: a stray '%' in a
// username/password/hash is common in hand-copied links, so fall back to the
// raw text instead of throwing URIError.
function tryDecode(v) {
  if (v == null) return '';
  try {
    return decodeURIComponent(v);
  } catch {
    return String(v);
  }
}

function q(params, ...keys) {
  for (const k of keys) {
    const v = params.get(k);
    if (v !== null && v !== '') return v;
  }
  return null;
}

function truthy(v) {
  return v === '1' || v === 'true';
}

// Normalized TLS: { enabled, server_name, insecure, alpn, utls_fingerprint, reality }
function buildTls(params, defaults = {}) {
  const security = (q(params, 'security') || defaults.security || '').toLowerCase();
  if (!security || security === 'none') return null;
  const tls = {
    enabled: true,
    server_name: null,
    insecure: false,
    alpn: null,
    utls_fingerprint: null,
    reality: null
  };
  const sni = q(params, 'sni', 'peer', 'host');
  if (sni) tls.server_name = sni;
  const fp = q(params, 'fp');
  if (fp) tls.utls_fingerprint = fp;
  const alpn = q(params, 'alpn');
  if (alpn) tls.alpn = alpn.split(',').map((s) => s.trim()).filter(Boolean);
  if (truthy(q(params, 'allowInsecure', 'insecure'))) tls.insecure = true;
  if (security === 'reality') {
    const pbk = q(params, 'pbk');
    if (pbk) tls.reality = { public_key: pbk, short_id: q(params, 'sid') || null };
  }
  return tls;
}

// Normalized transport: { type, path, host, service_name, early_data_header_name }
function buildTransport(network, params) {
  const net = (network || 'tcp').toLowerCase();
  const pathV = q(params, 'path');
  const hostV = q(params, 'host');
  const serviceName = q(params, 'serviceName', 'servicename');
  const headerType = (q(params, 'headerType') || '').toLowerCase();
  const ed = q(params, 'ed');

  switch (net) {
    case 'ws':
      return {
        type: 'ws',
        path: pathV || null,
        host: hostV || null,
        early_data_header_name: ed && parseInt(ed, 10) > 0 ? 'Sec-WebSocket-Protocol' : null
      };
    case 'httpupgrade':
      return { type: 'httpupgrade', path: pathV || null, host: hostV || null };
    case 'grpc':
      return { type: 'grpc', service_name: serviceName || pathV || null };
    case 'h2':
      return { type: 'http', path: pathV || null, host: hostV || null };
    case 'http':
      if (headerType === 'http') return { type: 'http', path: pathV || null, host: hostV || null };
      return null;
    case 'quic':
      return { type: 'quic' };
    // xhttp/splithttp only run on Xray-core; the normalized transport type is
    // 'xhttp' (what modes.needsXray and xray.streamSettings expect).
    case 'splithttp':
    case 'xhttp':
      return { type: 'xhttp', path: pathV || null, host: hostV || null };
    default:
      return null;
  }
}

function fragmentName(u, fallback) {
  if (u.hash && u.hash.length > 1) {
    try {
      const n = decodeURIComponent(u.hash.slice(1)).trim();
      if (n) return n;
    } catch { /* keep fallback */ }
  }
  return fallback;
}

function baseProfile(type, u, extra) {
  return {
    id: newId(),
    type,
    name: fragmentName(u, u.hostname),
    server: u.hostname,
    server_port: parseInt(u.port, 10) || 443,
    subId: null,
    raw: null,
    ...extra
  };
}

function parseVless(link) {
  const u = safeUrl(link);
  if (!u || u.protocol !== 'vless:') return null;
  const uuid = u.username ? tryDecode(u.username) : '';
  if (!uuid) return null;
  const p = baseProfile('vless', u, { uuid, flow: q(u.searchParams, 'flow') || null });
  p.tls = buildTls(u.searchParams);
  p.transport = buildTransport(q(u.searchParams, 'type') || 'tcp', u.searchParams);
  p.raw = link;
  return p;
}

function parseVmessUrl(link) {
  const u = safeUrl(link);
  if (!u || u.protocol !== 'vmess:') return null;
  const uuid = u.username ? tryDecode(u.username) : '';
  if (!uuid) return null;
  const p = baseProfile('vmess', u, { uuid, alter_id: 0, security: 'auto' });
  p.tls = buildTls(u.searchParams);
  p.transport = buildTransport(q(u.searchParams, 'type') || 'tcp', u.searchParams);
  p.raw = link;
  return p;
}

function parseVmess(link) {
  const jsonText = b64decode(link.slice('vmess://'.length));
  if (jsonText) {
    try {
      const j = JSON.parse(jsonText);
      if (j && j.add && j.id) {
        const params = new URLSearchParams();
        if (j.path) params.set('path', String(j.path));
        if (j.host) params.set('host', String(j.host));
        if (String(j.type || '').toLowerCase() === 'http') params.set('headerType', 'http');
        const p = {
          id: newId(),
          type: 'vmess',
          name: String(j.ps || j.remarks || j.add),
          server: String(j.add),
          server_port: parseInt(j.port, 10) || 443,
          uuid: String(j.id),
          alter_id: parseInt(j.aid, 10) || 0,
          security: String(j.scy || j.security || 'auto'),
          subId: null,
          raw: link
        };
        if (String(j.tls || '').toLowerCase() === 'tls') {
          const tls = { enabled: true, server_name: null, insecure: false, alpn: null, utls_fingerprint: null, reality: null };
          const sni = j.sni || j.host;
          if (sni) tls.server_name = String(sni);
          if (j.fp) tls.utls_fingerprint = String(j.fp);
          if (j.alpn) tls.alpn = String(j.alpn).split(',').map((s) => s.trim()).filter(Boolean);
          if (j.allowInsecure || j.insecure || j['skip-cert-verify'] === true || j['skip-cert-verify'] === 'true' || j['skip-cert-verify'] === 1) {
            tls.insecure = true;
          }
          p.tls = tls;
        } else {
          p.tls = null;
        }
        p.transport = buildTransport(String(j.net || 'tcp'), params);
        return p;
      }
    } catch { /* fall through to URL form */ }
  }
  return parseVmessUrl(link);
}

function parseTrojan(link) {
  const u = safeUrl(link);
  if (!u || u.protocol !== 'trojan:') return null;
  const password = u.username ? tryDecode(u.username) : '';
  if (!password) return null;
  const p = baseProfile('trojan', u, { password });
  p.tls = buildTls(u.searchParams, { security: 'tls' });
  p.transport = buildTransport(q(u.searchParams, 'type') || 'tcp', u.searchParams);
  p.raw = link;
  return p;
}

function parseShadowsocks(link) {
  const u = safeUrl(link);
  if (!u || u.protocol !== 'ss:') return null;
  const fragment = u.hash && u.hash.length > 1 ? tryDecode(u.hash.slice(1)) : '';
  const pluginRaw = q(u.searchParams, 'plugin');

  let method;
  let password;
  let host;
  let port;
  let name = fragment;

  if (u.username) {
    // SIP002: ss://<base64url(method:password)>@host:port#name
    let userInfo = b64decode(u.username);
    if (!userInfo || !userInfo.includes(':')) {
      try {
        userInfo = decodeURIComponent(u.username);
      } catch {
        userInfo = null;
      }
    }
    if (!userInfo || !userInfo.includes(':')) return null;
    const idx = userInfo.indexOf(':');
    method = userInfo.slice(0, idx);
    password = userInfo.slice(idx + 1);
    host = u.hostname;
    port = parseInt(u.port, 10) || 443;
    if (!name) name = host;
  } else {
    // Legacy: ss://base64(method:password@host:port)#name
    const rest = link.slice(5).split('#')[0].split('?')[0];
    const decoded = b64decode(rest);
    if (!decoded || !decoded.includes('@') || !decoded.includes(':')) return null;
    const atIdx = decoded.lastIndexOf('@');
    const userInfo = decoded.slice(0, atIdx);
    const hostPart = decoded.slice(atIdx + 1);
    const colonIdx = userInfo.indexOf(':');
    method = userInfo.slice(0, colonIdx);
    password = userInfo.slice(colonIdx + 1);
    const m = hostPart.match(/^\[?([^\]]+?)\]?:(\d+)$/);
    if (!m) return null;
    host = m[1];
    port = parseInt(m[2], 10) || 443;
    if (!name) name = host;
  }

  if (!method || !password || !host) return null;
  const p = {
    id: newId(),
    type: 'shadowsocks',
    name,
    server: host,
    server_port: port,
    method,
    password,
    subId: null,
    raw: link,
    tls: null,
    transport: null
  };
  if (pluginRaw) {
    const parts = pluginRaw.split(';');
    p.plugin = parts[0] || null;
    p.plugin_opts = parts.slice(1).join(';') || null;
  }
  return p;
}

function parseHysteria2(link) {
  const u = safeUrl(link);
  if (!u || (u.protocol !== 'hysteria2:' && u.protocol !== 'hy2:')) return null;
  const password = u.username ? tryDecode(u.username) : '';
  if (!password) return null;
  const p = baseProfile('hysteria2', u, { password });
  p.tls = buildTls(u.searchParams, { security: 'tls' });
  if (!p.tls) {
    p.tls = { enabled: true, server_name: null, insecure: false, alpn: null, utls_fingerprint: null, reality: null };
  }
  const obfs = q(u.searchParams, 'obfs');
  if (obfs) p.obfs = { type: obfs, password: q(u.searchParams, 'obfs-password') || null };
  p.transport = null;
  p.raw = link;
  return p;
}

function parseLink(link) {
  const t = String(link || '').trim();
  if (!t) return null;
  const scheme = (t.split('://')[0] || '').toLowerCase();
  switch (scheme) {
    case 'vless': return parseVless(t);
    case 'vmess': return parseVmess(t);
    case 'trojan': return parseTrojan(t);
    case 'ss': return parseShadowsocks(t);
    case 'hysteria2':
    case 'hy2': return parseHysteria2(t);
    default: return null;
  }
}

// Parse newline-separated links. Returns { profiles, failed }.
function parseLinks(text) {
  const lines = String(text || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const profiles = [];
  let failed = 0;
  for (const line of lines) {
    const p = parseLink(line);
    if (p) profiles.push(p);
    else failed += 1;
  }
  return { profiles, failed };
}

// Parse a subscription payload: raw list, or base64-encoded list.
// Returns { profiles, failed, error } where error is a code or null.
function parseSubscriptionText(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed) return { profiles: [], failed: 0, error: 'empty' };
  if (trimmed.includes('proxies:') && trimmed.includes('cipher:')) {
    return { profiles: [], failed: 0, error: 'clash-unsupported' };
  }
  let body = trimmed;
  if (!/(vless|vmess|trojan|ss|hysteria2|hy2):\/\//i.test(body)) {
    const decoded = b64decode(body);
    if (decoded && /(vless|vmess|trojan|ss|hysteria2|hy2):\/\//i.test(decoded)) body = decoded;
  }
  const { profiles, failed } = parseLinks(body);
  if (!profiles.length) return { profiles, failed, error: 'no-supported-links' };
  return { profiles, failed, error: null };
}

module.exports = {
  SUPPORTED_SCHEMES,
  newId,
  b64decode,
  parseLink,
  parseLinks,
  parseSubscriptionText
};
