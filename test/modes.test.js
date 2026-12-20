'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { coreFor, supports, engineCore, normalizeEngine, normalizeMode } = require('../src/modes');

const vless = (transport) => ({
  id: 'a', type: 'vless', server: '1.2.3.4', server_port: 443, uuid: 'u',
  transport: { type: transport }
});

test('xhttp runs only on xray', () => {
  assert.strictEqual(supports(vless('xhttp'), 'singbox'), false);
  assert.strictEqual(supports(vless('xhttp'), 'xray'), true);
  assert.strictEqual(coreFor(vless('xhttp')), 'xray');
  assert.strictEqual(engineCore(vless('xhttp'), 'singbox'), null);
  assert.strictEqual(engineCore(vless('xhttp'), 'tun2proxy'), 'xray');
});

test('hysteria2 and ss-plugin run only on sing-box', () => {
  const hysteria = { type: 'hysteria2', server: 'h', server_port: 443 };
  assert.strictEqual(engineCore(hysteria, 'xray'), null);
  assert.strictEqual(engineCore(hysteria, 'tun2proxy'), 'singbox');
  const ss = { type: 'shadowsocks', plugin: 'v2ray-plugin' };
  assert.strictEqual(engineCore(ss, 'xray'), null);
});

test('plain links default to sing-box', () => {
  assert.strictEqual(engineCore(vless('ws'), 'xray'), 'xray');
  assert.strictEqual(coreFor(vless('ws')), 'singbox');
});

test('unknown values fall back to defaults', () => {
  assert.strictEqual(normalizeEngine('bogus'), 'singbox');
  assert.strictEqual(normalizeMode('bogus'), 'proxy');
});
