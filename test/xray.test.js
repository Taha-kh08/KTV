'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { buildXrayConfig, buildXrayProbeConfig, tun2proxyArgs } = require('../src/xray');

function vless(transport) {
  return {
    id: 'a', type: 'vless', server: '18.216.161.175', server_port: 443,
    uuid: 'e55d27d1-9acb-43dc-a3e9-e6b4d2f0ee0a',
    tls: { enabled: true, server_name: 'cdn.example.com', utls_fingerprint: 'chrome' },
    transport: { type: transport, path: '/ktg-tunnel', host: 'cdn.example.com', service_name: 'ktg-tunnel' }
  };
}

test('xhttp vless maps to xray stream settings', () => {
  const cfg = buildXrayConfig(vless('xhttp'), { proxyPort: 2080, httpPort: 2081, workDir: '/tmp' });
  const out = cfg.outbounds[0];
  assert.strictEqual(out.protocol, 'vless');
  assert.strictEqual(out.streamSettings.network, 'xhttp');
  assert.strictEqual(out.streamSettings.xhttpSettings.path, '/ktg-tunnel');
  assert.strictEqual(out.streamSettings.tlsSettings.fingerprint, 'chrome');
  assert.strictEqual(cfg.inbounds[0].protocol, 'socks');
  assert.strictEqual(cfg.inbounds[0].port, 2080);
  assert.strictEqual(cfg.inbounds[1].protocol, 'http');
  assert.strictEqual(cfg.inbounds[1].port, 2081);
});

test('reality and grpc map correctly', () => {
  const profile = vless('grpc');
  profile.tls.reality = { public_key: 'PBK', short_id: '6ba85179' };
  const cfg = buildXrayConfig(profile, { proxyPort: 2080, httpPort: 2081, workDir: '/tmp' });
  assert.strictEqual(cfg.outbounds[0].streamSettings.security, 'reality');
  assert.strictEqual(cfg.outbounds[0].streamSettings.realitySettings.publicKey, 'PBK');
  assert.strictEqual(cfg.outbounds[0].streamSettings.grpcSettings.serviceName, 'ktg-tunnel');
});

test('tun adds a tun inbound and keeps the local proxy', () => {
  const cfg = buildXrayConfig(vless('xhttp'), {
    proxyPort: 2080, httpPort: 2081, workDir: '/tmp', useLocalDns: true,
    tun: { name: 'ktv-tun', mtu: 1500, address: '172.19.0.1/30' }
  });
  const tun = cfg.inbounds.find((inbound) => inbound.protocol === 'tun');
  assert.strictEqual(tun.settings.name, 'ktv-tun');
  assert.strictEqual(tun.settings.autoSystemDnsToGateway, true);
  assert.ok(cfg.inbounds.some((inbound) => inbound.protocol === 'http'));
});

test('probe config exposes only an http inbound', () => {
  const cfg = buildXrayProbeConfig(vless('xhttp'), 34567, '/tmp');
  assert.strictEqual(cfg.inbounds.length, 1);
  assert.strictEqual(cfg.inbounds[0].port, 34567);
});

test('tun2proxy args follow the local-dns switch', () => {
  const on = tun2proxyArgs({ proxyPort: 2080, tunName: 'ktv-tun', mtu: 1500, useLocalDns: true });
  assert.ok(on.includes('virtual'));
  const off = tun2proxyArgs({ proxyPort: 2080, tunName: 'ktv-tun', mtu: 1500, useLocalDns: false });
  assert.ok(off.includes('direct'));
});
