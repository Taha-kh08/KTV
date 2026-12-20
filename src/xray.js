'use strict';

// Build an Xray-core config from a normalized profile (vless/vmess/trojan/ss).

function userFromProfile(profile) {
  const user = { id: profile.uuid, encryption: 'none' };
  if (profile.flow) user.flow = profile.flow;
  if (profile.type === 'vmess') {
    user.security = profile.security || 'auto';
    user.alterId = profile.alter_id || 0;
  }
  return user;
}

function streamSettings(profile) {
  const t = profile.transport || {};
  const network = ['ws', 'grpc', 'xhttp', 'httpupgrade', 'http'].includes(t.type) ? t.type : 'tcp';
  const tls = profile.tls && profile.tls.enabled ? profile.tls : null;
  const isReality = !!(tls && tls.reality && tls.reality.public_key);
  const security = isReality ? 'reality' : tls ? 'tls' : 'none';
  const out = { network, security };

  if (isReality) {
    out.realitySettings = {
      fingerprint: tls.utls_fingerprint || 'chrome',
      publicKey: tls.reality.public_key
    };
    if (tls.server_name) out.realitySettings.serverName = tls.server_name;
    if (tls.reality.short_id) out.realitySettings.shortId = tls.reality.short_id;
  } else if (tls) {
    const block = {};
    if (tls.server_name) block.serverName = tls.server_name;
    if (tls.insecure) block.allowInsecure = true;
    if (Array.isArray(tls.alpn) && tls.alpn.length) block.alpn = tls.alpn;
    if (tls.utls_fingerprint) block.fingerprint = tls.utls_fingerprint;
    out.tlsSettings = block;
  }

  const path = t.path || '/';
  if (network === 'xhttp') {
    out.xhttpSettings = { path };
    if (t.host) out.xhttpSettings.host = t.host;
  } else if (network === 'ws') {
    out.wsSettings = { path };
    if (t.host) out.wsSettings.headers = { Host: t.host };
  } else if (network === 'grpc') {
    out.grpcSettings = { serviceName: t.service_name || '' };
  } else if (network === 'httpupgrade') {
    out.httpupgradeSettings = { path };
    if (t.host) out.httpupgradeSettings.host = t.host;
  } else if (network === 'http') {
    out.httpSettings = { path };
    if (t.host) out.httpSettings.host = String(t.host).split(',').map((item) => item.trim()).filter(Boolean);
  }
  return out;
}

function outboundFromProfile(profile) {
  let protocol;
  let settings;
  switch (profile.type) {
    case 'vless':
      protocol = 'vless';
      settings = { vnext: [{ address: profile.server, port: profile.server_port, users: [userFromProfile(profile)] }] };
      break;
    case 'vmess':
      protocol = 'vmess';
      settings = { vnext: [{ address: profile.server, port: profile.server_port, users: [userFromProfile(profile)] }] };
      break;
    case 'trojan':
      protocol = 'trojan';
      settings = { servers: [{ address: profile.server, port: profile.server_port, password: profile.password || '' }] };
      break;
    case 'shadowsocks':
      protocol = 'shadowsocks';
      settings = { servers: [{ address: profile.server, port: profile.server_port, method: profile.method || '', password: profile.password || '' }] };
      break;
    default:
      throw new Error('unsupported-profile-type');
  }
  return { tag: 'proxy', protocol, settings, streamSettings: streamSettings(profile) };
}

function buildXrayConfig(profile, options) {
  const proxyPort = options.proxyPort || 2080;
  const httpPort = options.httpPort || proxyPort + 1;
  const tun = options.tun || null;
  const logDir = options.workDir || '.';
  const inbounds = [];
  if (tun) {
    inbounds.push({
      protocol: 'tun',
      tag: 'tun-in',
      settings: {
        name: tun.name || 'ktv-tun',
        mtu: tun.mtu || 1500,
        gateway: [tun.address || '172.19.0.1/30'],
        autoSystemRoutingTable: ['0.0.0.0/0', '::/0'],
        autoSystemDnsToGateway: options.useLocalDns !== false
      }
    });
  }
  inbounds.push({
    protocol: 'socks',
    tag: 'socks-in',
    listen: '127.0.0.1',
    port: proxyPort,
    settings: { auth: 'noauth', udp: true }
  });
  inbounds.push({ protocol: 'http', tag: 'http-in', listen: '127.0.0.1', port: httpPort });
  return {
    log: {
      loglevel: 'warning',
      error: `${logDir}/xray-error.log`,
      access: `${logDir}/xray-access.log`
    },
    inbounds,
    outbounds: [outboundFromProfile(profile)]
  };
}

function buildXrayProbeConfig(profile, httpPort, workDir) {
  return {
    log: { loglevel: 'error', error: `${workDir || '.'}/probe-xray-error.log` },
    inbounds: [{ protocol: 'http', tag: 'probe-in', listen: '127.0.0.1', port: httpPort }],
    outbounds: [outboundFromProfile(profile)]
  };
}

function tun2proxyArgs({ proxyPort, tunName, mtu, useLocalDns }) {
  return [
    '--proxy', `socks5://127.0.0.1:${proxyPort || 2080}`,
    '--tun', tunName || 'ktv-tun',
    '--setup',
    '--mtu', String(mtu || 1500),
    '--dns', useLocalDns === false ? 'direct' : 'virtual'
  ];
}

module.exports = { outboundFromProfile, buildXrayConfig, buildXrayProbeConfig, tun2proxyArgs };
