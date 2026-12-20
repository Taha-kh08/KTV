'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { parseLink, parseLinks, parseSubscriptionText } = require('../src/parse');
const { profileFromManual } = require('../src/configgen');

test('hy2:// alias parses as hysteria2', () => {
  const p = parseLink('hy2://secret@example.com:8443?sni=example.com&obfs=salamander&obfs-password=x#Hy2');
  assert.ok(p);
  assert.strictEqual(p.type, 'hysteria2');
  assert.strictEqual(p.password, 'secret');
  assert.strictEqual(p.server_port, 8443);
  assert.strictEqual(p.tls.enabled, true);
  assert.strictEqual(p.tls.server_name, 'example.com');
  assert.strictEqual(p.obfs.type, 'salamander');
});

test('malformed percent-encoding never aborts a link batch', () => {
  const text = [
    'vless://bad%zz@example.com:443?security=tls#100%done',
    'trojan://p%ss@example.com:443?sni=example.com#50%',
    'hysteria2://p%w@example.com:443?sni=example.com#x%',
    'vless://ok@example.com:443?security=tls#Good'
  ].join('\n');
  let out;
  assert.doesNotThrow(() => { out = parseLinks(text); });
  assert.strictEqual(out.profiles.length, 4);
  assert.strictEqual(out.failed, 0);
  assert.strictEqual(out.profiles[3].name, 'Good');
});

test('base64 subscription with hy2 links is detected', () => {
  const body = ['hy2://pw@example.com:443?sni=example.com#A'].join('\n');
  const res = parseSubscriptionText(Buffer.from(body, 'utf8').toString('base64'));
  assert.strictEqual(res.error, null);
  assert.strictEqual(res.profiles.length, 1);
  assert.strictEqual(res.profiles[0].type, 'hysteria2');
});

test('vmess JSON allowInsecure maps to tls.insecure', () => {
  const cfg = {
    v: '2', ps: 'V', add: 'example.com', port: '443', id: 'uuid-1', aid: '0',
    scy: 'auto', net: 'ws', type: 'none', host: 'example.com', path: '/ws',
    tls: 'tls', sni: 'example.com', allowInsecure: true
  };
  const p = parseLink('vmess://' + Buffer.from(JSON.stringify(cfg), 'utf8').toString('base64'));
  assert.ok(p);
  assert.strictEqual(p.tls.enabled, true);
  assert.strictEqual(p.tls.insecure, true);
});

test('xhttp/splithttp links normalize to the xhttp transport', () => {
  const { needsXray, coreFor } = require('../src/modes');
  const { buildXrayConfig } = require('../src/xray');
  for (const net of ['xhttp', 'splithttp']) {
    const p = parseLink(`vless://uuid-1@example.com:443?security=tls&type=${net}&path=%2Fxh&host=cdn.example.com#XH`);
    assert.ok(p);
    assert.strictEqual(p.transport.type, 'xhttp');
    assert.strictEqual(p.transport.path, '/xh');
    assert.strictEqual(p.transport.host, 'cdn.example.com');
    assert.strictEqual(needsXray(p), true);
    assert.strictEqual(coreFor(p), 'xray');
    const cfg = buildXrayConfig(p, { proxyPort: 2080, httpPort: 2081, workDir: '/tmp' });
    assert.strictEqual(cfg.outbounds[0].streamSettings.network, 'xhttp');
    assert.strictEqual(cfg.outbounds[0].streamSettings.xhttpSettings.path, '/xh');
    assert.strictEqual(cfg.outbounds[0].streamSettings.xhttpSettings.host, 'cdn.example.com');
  }
  // vmess JSON share links carry the same network field
  const vmess = {
    v: '2', ps: 'V', add: 'example.com', port: '443', id: 'uuid-1', aid: '0',
    net: 'xhttp', path: '/v', host: 'example.com', tls: 'tls'
  };
  const pv = parseLink('vmess://' + Buffer.from(JSON.stringify(vmess), 'utf8').toString('base64'));
  assert.strictEqual(pv.transport.type, 'xhttp');
  assert.strictEqual(needsXray(pv), true);
});

test('manual H2 network maps to the normalized http transport', () => {
  const p = profileFromManual({
    type: 'vless', server: 'example.com', server_port: '443', uuid: 'uuid-1',
    tlsSecurity: 'tls', network: 'h2', path: '/h2', host: 'cdn.example.com'
  });
  assert.strictEqual(p.transport.type, 'http');
  assert.strictEqual(p.transport.path, '/h2');
  assert.strictEqual(p.transport.host, 'cdn.example.com');
});

test('manual hysteria2 profile always carries a TLS block', () => {
  const p = profileFromManual({
    type: 'hysteria2', server: 'example.com', server_port: '443', password: 'pw',
    tlsSecurity: 'reality', pbk: '', sni: 'example.com'
  });
  assert.strictEqual(p.type, 'hysteria2');
  assert.ok(p.tls);
  assert.strictEqual(p.tls.enabled, true);
  assert.strictEqual(p.tls.server_name, 'example.com');
  assert.strictEqual(p.tls.reality, null);
});
