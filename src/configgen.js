'use strict';

// Build sing-box config objects from normalized profiles + app settings.

// Windows process_name matching: emit both the bare image name and the .exe
// form so routing works regardless of how this sing-box build normalizes names.
function cleanProcessNames(processList) {
  const out = [];
  const seen = new Set();
  const push = (v) => {
    v = String(v || '').trim();
    const key = v.toLowerCase();
    if (!v || seen.has(key)) return;
    seen.add(key);
    out.push(v);
  };
  for (const p of processList || []) {
    push(p);
    if (/\.exe$/i.test(p)) push(p.slice(0, -4));
    else push(`${p}.exe`);
  }
  return out;
}

// Domain suffixes for website apps (YouTube / Twitch) are matched by
// sing-box against the sniffed SNI/Host, independent of which browser is used.
function cleanDomains(domainList) {
  const out = [];
  const seen = new Set();
  for (const d of domainList || []) {
    const v = String(d || '').trim().toLowerCase().replace(/^\*\./, '').replace(/^\.+/, '');
    if (!v || seen.has(v)) continue;
    seen.add(v);
    out.push(v);
  }
  return out;
}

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
  // Two ways to route Warp when plain UDP is unusable:
  //  - warpUpstreamProfile: dial the WireGuard handshake THROUGH the user's
  //    own server outbound (detour) — WireGuard-over-TCP, works whenever the
  //    upstream server works;
  //  - psiphonSocksPort: dial through the local warp-plus SOCKS5 sidecar.
  const upstream = settings.warpUpstreamProfile && settings.warpUpstreamProfile.type !== 'wireguard'
    ? settings.warpUpstreamProfile
    : null;
  const psiphonPort = Number.isInteger(settings.psiphonSocksPort) ? settings.psiphonSocksPort : null;
  const useSidecar = isWireguard && !!psiphonPort && !upstream;
  // Per-app VPN: a TUN interface captures EVERY app's traffic; route rules
  // send only the selected apps' flows to their chosen outbound (primary
  // 'proxy' or an extra exit) and let everything else exit direct.
  // New shape (src/approutes.js): { rules: [{ tag, processes?, domains? }],
  // exits: [{ tag, profile }] }. Legacy shape { processes: [...] } is still
  // accepted and routes those processes through the primary outbound.
  let appVpn = null;
  if (settings.appVpn && typeof settings.appVpn === 'object') {
    if (Array.isArray(settings.appVpn.rules)) {
      appVpn = {
        rules: settings.appVpn.rules.filter((r) => r && typeof r.tag === 'string'),
        exits: Array.isArray(settings.appVpn.exits)
          ? settings.appVpn.exits.filter((e) => e && e.tag && e.profile
            && e.tag !== 'proxy' && e.tag !== 'direct')
          : [],
        rest: settings.appVpn.rest === 'proxy' ? 'proxy' : 'direct'
      };
    } else if (Array.isArray(settings.appVpn.processes) && settings.appVpn.processes.length > 0) {
      appVpn = {
        rules: [{ tag: 'proxy', processes: settings.appVpn.processes, domains: [] }],
        exits: [],
        rest: 'direct'
      };
    }
  }
  // Whole-PC TUN: a tun inbound plus the local mixed proxy. Per-app VPN
  // already owns its own tun inbound, so the two are mutually exclusive.
  const fullTun = settings.tun === true && !appVpn;
  const outbounds = [];
  let endpoints = null;
  if (isWireguard && upstream) {
    outbounds.push(outboundFromProfile(upstream, 'warp-srv'));
    const ep = endpointFromWireguard(selected, 'proxy');
    ep.detour = 'warp-srv';
    endpoints = [ep];
  } else if (isWireguard && !useSidecar) {
    endpoints = [endpointFromWireguard(selected, 'proxy')];
  } else if (useSidecar) {
    outbounds.push({
      type: 'socks',
      tag: 'proxy',
      server: '127.0.0.1',
      server_port: psiphonPort,
      version: '5'
    });
  } else {
    outbounds.push(outboundFromProfile(selected, 'proxy'));
  }
  outbounds.push({ type: 'direct', tag: 'direct' });
  // Per-app exits: each distinct chosen server becomes its own outbound
  // (wireguard servers become additional endpoints) so apps can leave
  // through different servers at the same time.
  if (appVpn) {
    for (const ex of appVpn.exits) {
      if (ex.profile.type === 'wireguard') {
        if (!endpoints) endpoints = [];
        endpoints.push(endpointFromWireguard(ex.profile, ex.tag));
      } else {
        outbounds.push(outboundFromProfile(ex.profile, ex.tag));
      }
    }
  }
  const dnsServers = [
    { type: 'https', tag: 'remote', server: '1.1.1.1', detour: 'proxy' },
    { type: 'local', tag: 'local' }
  ];
  if (appVpn) {
    for (const ex of appVpn.exits) {
      dnsServers.push({
        type: 'https', tag: `remote-${ex.tag}`, server: '1.1.1.1', detour: ex.tag
      });
    }
  }
  const dnsServerFor = (tag) => (tag === 'proxy' ? 'remote' : `remote-${tag}`);
  const appRestProxy = !!(appVpn && appVpn.rest === 'proxy');
  const dnsRules = [];
  if (appVpn) {
    for (const rule of appVpn.rules) {
      if (!rule) continue;
      const domains = cleanDomains(rule.domains);
      const procs = cleanProcessNames(rule.processes || []);
      const server = rule.tag === 'direct' ? 'local' : dnsServerFor(rule.tag);
      if (domains.length) {
        // website apps: resolve only their domains through the same exit
        dnsRules.push({ domain_suffix: domains, server });
      } else if (procs.length) {
        // native apps: every DNS query they make rides their exit
        dnsRules.push({ process_name: procs, server });
      }
    }
  }
  const appRouteRules = [];
  if (appVpn) {
    for (const rule of appVpn.rules) {
      if (!rule) continue;
      const procs = cleanProcessNames(rule.processes || []);
      const domains = cleanDomains(rule.domains);
      if (procs.length && domains.length) {
        appRouteRules.push({ process_name: procs, domain_suffix: domains, outbound: rule.tag });
      } else if (procs.length) {
        appRouteRules.push({ process_name: procs, outbound: rule.tag });
      } else if (domains.length) {
        appRouteRules.push({ domain_suffix: domains, outbound: rule.tag });
      }
    }
  }
  const config = {
    log: { level: 'info', timestamp: true },
    dns: {
      servers: dnsServers,
      // per-app: the picked apps' DNS queries ride the same exit as their
      // traffic, everything else resolves on the real network so unselected
      // apps behave exactly as without VPN (or through the tunnel when the
      // default route for other apps is set to proxy)
      rules: dnsRules,
      final: appVpn ? (appRestProxy ? 'remote' : 'local') : 'remote',
      strategy: 'prefer_ipv4'
    },
    inbounds: appVpn
      ? [
          {
            type: 'tun',
            tag: 'tun-in',
            interface_name: 'ktg0',
            address: ['172.19.0.1/30'],
            mtu: 9000,
            auto_route: true,
            strict_route: false,
            // process_name/process_path routing on Windows TUN only works with
            // the gvisor (userspace) stack: "system"/"mixed" hand TCP to the
            // OS stack where sing-box cannot attribute packets to a process,
            // so the rules silently never match and everything stays direct
            stack: 'gvisor'
          },
          { type: 'mixed', tag: 'mixed-in', listen: '127.0.0.1', listen_port: mixedPort }
        ]
      : fullTun
        ? [
            {
              type: 'tun',
              tag: 'tun-in',
              interface_name: 'ktv-tun',
              address: ['172.19.0.1/30'],
              mtu: 1500,
              auto_route: true,
              strict_route: true
            },
            { type: 'mixed', tag: 'mixed-in', listen: '127.0.0.1', listen_port: mixedPort }
          ]
        : [
            { type: 'mixed', tag: 'mixed-in', listen: '127.0.0.1', listen_port: mixedPort }
          ],
    outbounds,
    route: {
      rules: appVpn
        ? [
            { action: 'sniff' },
            { protocol: 'dns', action: 'hijack-dns' },
            // only the picked apps ride the tunnel; every other process
            // (and any unmatched traffic) falls through to the direct final.
            // Native apps match process_name (both bare base name and .exe);
            // website apps match the sniffed domain_suffix (any browser).
            ...appRouteRules
          ]
        : [
            { action: 'sniff' },
            { protocol: 'dns', action: 'hijack-dns' },
            ...(fullTun && settings.useLocalDns === false
              ? [{ port: 53, action: 'route', outbound: 'direct' }]
              : [])
          ],
      default_domain_resolver: 'local',
      // make sing-box attribute every TUN connection to its owning process even
      // when the rule's process list would otherwise be treated as optional
      ...(appVpn ? { find_process: true } : {}),
      final: appVpn ? (appRestProxy ? 'proxy' : 'direct') : 'proxy',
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
  if (type === 'hysteria2') {
    // QUIC/Hysteria2 is TLS-only: the sing-box outbound fails to start without
    // a tls block, and the manual form hides/ignores the security field for it.
    p.tls = {
      enabled: true,
      server_name: String(f.sni || '').trim() || null,
      insecure: !!f.insecure,
      alpn: String(f.alpn || '').trim()
        ? String(f.alpn).split(',').map((s) => s.trim()).filter(Boolean)
        : null,
      utls_fingerprint: null,
      reality: null
    };
    return p;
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
  // the manual form labels HTTP/2 as "h2" (like V2Ray links do); both cores
  // expect the normalized transport name "http"
  const rawNet = String(f.network || 'tcp');
  const net = rawNet === 'h2' ? 'http' : rawNet;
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
