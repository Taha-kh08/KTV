'use strict';

// Cloudflare Warp support: register a WireGuard keypair with the Cloudflare
// client API (the same endpoint tools like wgcf use), then expose the account
// fields the app needs to build a sing-box wireguard endpoint profile.

const crypto = require('crypto');
const https = require('https');

const API_HOST = 'api.cloudflareclient.com';
// Client API versions known to accept registrations; tried in order.
const API_VERSIONS = ['v0a2158', 'v0a400'];
const WARP_ENDPOINT_FALLBACK = { host: 'engage.cloudflareclient.com', port: 2408 };
const WARP_PROFILE_ID = 'warp-cloudflare';

class WarpError extends Error {
  constructor(code) {
    super(code);
    this.name = 'WarpError';
    this.code = code;
  }
}

function httpsJson(options, body) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const done = (ok, value) => {
      if (settled) return;
      settled = true;
      if (ok) resolve(value); else reject(value);
    };
    const req = https.request(options, (res) => {
      res.setEncoding('utf8');
      let buf = '';
      res.on('data', (c) => { buf += c; });
      res.on('end', () => done(true, { status: res.statusCode, text: buf }));
      // a socket reset after the response headers does not emit the request's
      // 'error' event; without these listeners it could hang or throw uncaught
      res.on('error', () => done(false, new WarpError('warp-network')));
      res.on('aborted', () => done(false, new WarpError('warp-network')));
      res.on('close', () => { if (!res.complete) done(false, new WarpError('warp-network')); });
    });
    req.setTimeout(15000, () => req.destroy(new WarpError('warp-timeout')));
    req.on('error', (err) => {
      done(false, err instanceof WarpError ? err : new WarpError('warp-network'));
    });
    if (body) req.write(body);
    req.end();
  });
}

// Default transport: Node https. Ignores the system proxy.
async function nodeTransport(method, url, headers, body) {
  const u = new URL(url);
  return httpsJson({
    host: u.hostname,
    path: `${u.pathname}${u.search}`,
    method,
    headers: { ...headers, ...(body ? { 'Content-Length': Buffer.byteLength(body) } : {}) }
  }, body);
}

// Raw 32-byte keys as base64 (what WireGuard / sing-box expect), plus the
// DER-SPKI form the Cloudflare API wants in the registration payload.
function generateKeyPair() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('x25519');
  const spki = publicKey.export({ type: 'spki', format: 'der' });   // 44 bytes: 12 prefix + 32 raw
  const pkcs8 = privateKey.export({ type: 'pkcs8', format: 'der' }); // 48 bytes: 16 prefix + 32 raw
  return {
    publicKey: spki.subarray(12).toString('base64'),
    publicKeySpki: spki.toString('base64'),
    privateKey: pkcs8.subarray(16).toString('base64')
  };
}

// options.transport: single legacy transport (tests).
// options.transports: ordered list tried in sequence (main.js). Each transport
// is async (method, url, headers, body) -> { status, text }.
// Default order: Node https first — the Chromium (net.fetch) TLS handshake to
// the Cloudflare API is actively reset on some filtered networks while
// Node's OpenSSL handshake passes; net.fetch (system-proxy aware) stays the
// fallback for networks where direct egress is blocked but a proxy exists.
async function registerWarp(options = {}) {
  const transports = options.transport
    ? [options.transport]
    : (options.transports || [nodeTransport]);
  const keys = generateKeyPair();
  const body = JSON.stringify({
    key: keys.publicKeySpki,
    install_id: '',
    fcm_token: '',
    tos: new Date().toISOString(),
    model: 'PC',
    serial_number: crypto.randomUUID(),
    locale: 'en_US'
  });
  const headers = {
    'Content-Type': 'application/json',
    'User-Agent': 'okhttp/3.12.1',
    Accept: 'application/json'
  };
  let lastErr = null;
  for (const transport of transports) {
    for (const version of API_VERSIONS) {
      try {
        const res = await transport('POST', `https://${API_HOST}/${version}/reg`, headers, body);
        const status = res && res.status;
        let json = null;
        try { json = JSON.parse(res.text); } catch { /* non-json body */ }
        if (status >= 200 && status < 300 && json) {
          return normalizeRegistration(json, keys);
        }
        lastErr = new WarpError(`warp-api-${status || 'unknown'}`);
      } catch (err) {
        lastErr = err instanceof WarpError ? err : new WarpError('warp-network');
      }
    }
  }
  throw lastErr || new WarpError('warp-network');
}

function withPrefix(addr, suffix) {
  const s = String(addr || '').trim();
  if (!s) return null;
  return s.includes('/') ? s : `${s}${suffix}`;
}

function normalizeRegistration(reg, keys) {
  const cfg = reg && reg.config;
  const iface = cfg && cfg.interface;
  const peer = cfg && Array.isArray(cfg.peers) ? cfg.peers[0] : null;
  const addresses = iface && iface.addresses;
  const v4 = withPrefix(addresses && addresses.v4, '/32');
  const v6 = withPrefix(addresses && addresses.v6, '/128');
  const peerKey = peer && peer.public_key;
  if (!v4 || !peerKey) throw new WarpError('warp-response');
  let host = WARP_ENDPOINT_FALLBACK.host;
  let port = WARP_ENDPOINT_FALLBACK.port;
  const endpoint = peer.endpoint;
  let endpointStr = null;
  if (typeof endpoint === 'string') endpointStr = endpoint;
  else if (endpoint && typeof endpoint === 'object') endpointStr = endpoint.v4 || endpoint.v6 || null;
  if (endpointStr) {
    const m = /^(?:\[([^\]]+)\]|([^:\s]+)):(\d+)$/.exec(endpointStr);
    if (m) {
      host = m[1] || m[2];
      port = parseInt(m[3], 10) || port;
    }
  }
  return {
    registered: true,
    apiId: reg.id || null,
    privateKey: keys.privateKey,
    publicKey: keys.publicKey,
    peerPublicKey: peerKey,
    addressV4: v4,
    addressV6: v6 || null,
    endpointHost: host,
    endpointPort: port,
    updatedAt: Date.now()
  };
}

// Stored account -> normalized profile consumed by configgen (type wireguard).
function profileFromAccount(w) {
  if (!w || !w.privateKey || !w.peerPublicKey || !w.addressV4) {
    throw new WarpError('warp-not-registered');
  }
  return {
    id: WARP_PROFILE_ID,
    type: 'wireguard',
    name: 'Warp (Cloudflare)',
    server: w.endpointHost || WARP_ENDPOINT_FALLBACK.host,
    server_port: w.endpointPort || WARP_ENDPOINT_FALLBACK.port,
    local_address: [w.addressV4, w.addressV6].filter(Boolean),
    private_key: w.privateKey,
    peer_public_key: w.peerPublicKey,
    mtu: 1280,
    subId: null,
    raw: null,
    tls: null,
    transport: null,
    isWarp: true
  };
}

// UI-safe view of the stored account: never exposes the private key.
function publicWarp(w) {
  const a = w || {};
  return {
    registered: !!a.registered,
    enabled: !!a.enabled,
    server: a.endpointHost
      ? `${a.endpointHost}:${a.endpointPort || WARP_ENDPOINT_FALLBACK.port}`
      : null,
    updatedAt: a.updatedAt || null,
    profileId: WARP_PROFILE_ID
  };
}

module.exports = {
  WARP_PROFILE_ID,
  WARP_ENDPOINT_FALLBACK,
  WarpError,
  generateKeyPair,
  registerWarp,
  nodeTransport,
  profileFromAccount,
  publicWarp
};
