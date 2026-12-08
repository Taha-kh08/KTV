'use strict';

// Build sing-box config objects from normalized profiles + app settings.

function tlsOut(p) {
  if (!p.tls || !p.tls.enabled) return null;
  const tls = { enabled: true };
  if (p.tls.server_name) tls.server_name = p.tls.server_name;
  if (p.tls.insecure) tls.insecure = true;
  if (Array.isArray(p.tls.alpn) && p.tls.alpn.length) tls.alpn = p.tls.alpn;
  const isReality = p.type === 'vless' && p.tls.reality && p.tls.reality.public_key;
  if (p.tls.utls_fingerprint || isReality) {
    tls.utls = { enabled: true, fingerprint: p.tls.utls_fingerprint || 'chrome' };
  }
  if (isReality) {
    tls.reality = { enabled: true, public_key: p.tls.reality.public_key };
    if (p.tls.reality.short_id) tls.reality.short_id = p.tls.reality.short_id;
  }
  return tls;
}

function transportOut(p) {
  const t = p.transport;
  if (!t || !t.type) return null;
  const out = { type: t.type };
  if (t.path) out.path = t.path;
  if (t.host) {
    if (t.type === 'ws') out.headers = { Host: t.host };
    else if (t.type === 'http') out.host = Array.isArray(t.host) ? t.host : String(t.host).split(',').map((s) => s.trim()).filter(Boolean);
    else out.host = t.host;
  }
  if (t.service_name) out.service_name = t.service_name;
  if (t.early_data_header_name) out.early_data_header_name = t.early_data_header_name;
  return out;
}

function outboundFromProfile(p, tag) {
  let ob;
  switch (p.type) {
    case 'vless':
      ob = { type: 'vless', server: p.server, server_port: p.server_port, uuid: p.uuid };
      if (p.flow) ob.flow = p.flow;
      break;
    case 'vmess':
      ob = {
        type: 'vmess',
        server: p.server,
        server_port: p.server_port,
        uuid: p.uuid,
        security: p.security || 'auto',
        alter_id: p.alter_id || 0
      };
      break;
    case 'trojan':
      ob = { type: 'trojan', server: p.server, server_port: p.server_port, password: p.password };
      break;
    case 'shadowsocks':
      ob = { type: 'shadowsocks', server: p.server, server_port: p.server_port, method: p.method, password: p.password };
      if (p.plugin) {
        ob.plugin = p.plugin;
        ob.plugin_opts = p.plugin_opts || '';
      }
      break;
    case 'hysteria2':
      ob = { type: 'hysteria2', server: p.server, server_port: p.server_port, password: p.password };
      if (p.obfs && p.obfs.type) {
        ob.obfs = { type: p.obfs.type };
        if (p.obfs.password) ob.obfs.password = p.obfs.password;
      }
      break;
    default:
      throw new Error('unsupported-profile-type');
  }
  ob.tag = tag;
  const tls = tlsOut(p);
  if (tls) ob.tls = tls;
  const transport = transportOut(p);
  if (transport) ob.transport = transport;
  return ob;
}

// Warp (and any WireGuard profile) becomes a sing-box wireguard *endpoint*.
// sing-box 1.11+ deprecated the wireguard outbound; endpoints are the current form.
function endpointFromWireguard(p, tag) {
  if (!p.private_key || !p.peer_public_key) throw new Error('warp-not-registered');
  return {
    type: 'wireguard',
    tag,
    address: Array.isArray(p.local_address) && p.local_address.length
      ? p.local_address
      : ['172.16.0.2/32'],
    private_key: p.private_key,
    mtu: p.mtu || 1280,
    peers: [{
      address: p.server,
      port: p.server_port,
      public_key: p.peer_public_key,
      allowed_ips: ['0.0.0.0/0', '::/0']
    }]
  };
}

function buildConfig(selected, settings) {
  if (!selected) throw new Error('no-profile');
  const mixedPort = settings.mixedPort || 2080;
  const clashPort = settings.clashPort || 9090;
  const cachePath = settings.cachePath || 'cache.db';
  const isWireguard = selected.type === 'wireguard';
  const outbounds = [];
  let endpoints = null;
  if (isWireguard) {
    endpoints = [endpointFromWireguard(selected, 'proxy')];
  } else {
    outbounds.push(outboundFromProfile(selected, 'proxy'));
  }
  outbounds.push({ type: 'direct', tag: 'direct' });
  const config = {
    log: { level: 'info', timestamp: true },
    dns: {
      servers: [
        { type: 'https', tag: 'remote', server: '1.1.1.1', detour: 'proxy' },
        { type: 'local', tag: 'local' }
      ],
      final: 'remote',
      strategy: 'prefer_ipv4'
    },
    inbounds: [
      { type: 'mixed', tag: 'mixed-in', listen: '127.0.0.1', listen_port: mixedPort }
    ],
    outbounds,
    route: {
      rules: [{ action: 'sniff' }, { protocol: 'dns', action: 'hijack-dns' }],
      default_domain_resolver: 'local',
      final: 'proxy',
      auto_detect_interface: true
    },
    experimental: {
      clash_api: { external_controller: `127.0.0.1:${clashPort}`, default_mode: 'Rule' },
      cache_file: { enabled: true, path: cachePath }
    }
  };
  if (endpoints) config.endpoints = endpoints;
  return config;
}

// Manual entry form -> normalized profile. Throws Error with a short code.
function profileFromManual(f) {
  const type = String(f.type || '').toLowerCase();
  const server = String(f.server || '').trim();
  if (!['vless', 'vmess', 'trojan', 'shadowsocks', 'hysteria2'].includes(type)) {
    throw new Error('bad-type');
  }
  if (!server) throw new Error('bad-server');
  const portRaw = String(f.server_port == null ? '' : f.server_port).trim();
  if (!/^\d+$/.test(portRaw)) throw new Error('bad-port');
  const server_port = parseInt(portRaw, 10);
  if (server_port < 1 || server_port > 65535) {
    throw new Error('bad-port');
  }
  const p = {
    id: null,
    type,
    name: String(f.name || '').trim() || server,
    server,
    server_port,
    subId: null,
    raw: null,
    tls: null,
    transport: null
  };
  if (type === 'vless' || type === 'vmess') {
    const uuid = String(f.uuid || '').trim();
    if (!uuid) throw new Error('bad-uuid');
    p.uuid = uuid;
    if (type === 'vmess') {
      p.security = String(f.security_enc || 'auto');
      p.alter_id = parseInt(f.alter_id, 10) || 0;
    }
    if (type === 'vless' && f.flow) p.flow = String(f.flow);
  } else {
    const password = String(f.password || '');
    if (!password) throw new Error('bad-password');
    p.password = password;
    if (type === 'shadowsocks') {
      const method = String(f.method || '').trim();
      if (!method) throw new Error('bad-method');
      p.method = method;
      if (f.plugin) {
        p.plugin = String(f.plugin);
        p.plugin_opts = String(f.plugin_opts || '');
      }
    }
  }
  const sec = String(f.tlsSecurity || 'none');
  if (sec === 'tls' || sec === 'reality') {
    p.tls = {
      enabled: true,
      server_name: String(f.sni || '').trim() || null,
      insecure: !!f.insecure,
      alpn: String(f.alpn || '').trim()
        ? String(f.alpn).split(',').map((s) => s.trim()).filter(Boolean)
        : null,
      utls_fingerprint: String(f.fingerprint || '').trim() || null,
      reality: sec === 'reality'
        ? { public_key: String(f.pbk || '').trim() || null, short_id: String(f.sid || '').trim() || null }
        : null
    };
    if (sec === 'reality' && !p.tls.reality.public_key) throw new Error('bad-pbk');
  }
  const net = String(f.network || 'tcp');
  if (net !== 'tcp') {
    p.transport = {
      type: net,
      path: String(f.path || '').trim() || null,
      host: String(f.host || '').trim() || null,
      service_name: String(f.serviceName || '').trim() || null,
      early_data_header_name: null
    };
    if (net === 'grpc' && !p.transport.service_name) throw new Error('bad-service-name');
  }
  return p;
}

module.exports = { buildConfig, endpointFromWireguard, outboundFromProfile, profileFromManual };
