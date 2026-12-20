'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { groupKey, variantSignature, groups, choose, runnable } = require('../src/groups');

function profile(id, sub, transport, port, sni) {
  return {
    id, subId: sub, type: 'vless', name: id, server: '18.216.161.175', server_port: port,
    tls: { enabled: true, server_name: sni },
    transport: { type: transport }
  };
}

test('variants of one server form one group', () => {
  const list = [profile('a', 's1', 'xhttp', 443, 'x'), profile('b', 's1', 'ws', 443, 'x'), profile('c', 's1', 'grpc', 443, 'x')];
  const list2 = groups(list, {});
  assert.strictEqual(list2.length, 1);
  assert.strictEqual(list2[0].variants.length, 3);
  assert.strictEqual(list2[0].key, groupKey(list[0]));
});

test('same server in two subscriptions is not merged', () => {
  assert.strictEqual(groups([profile('a', 's1', 'ws', 443, 'x'), profile('b', 's2', 'ws', 443, 'x')], {}).length, 2);
});

test('signatures include port and sni', () => {
  assert.notStrictEqual(variantSignature(profile('a', 's1', 'ws', 443, 'one')), variantSignature(profile('b', 's1', 'ws', 8443, 'one')));
  assert.notStrictEqual(variantSignature(profile('a', 's1', 'ws', 443, 'one')), variantSignature(profile('c', 's1', 'ws', 443, 'two')));
});

test('pinned variant wins and survives new ids', () => {
  const old = profile('old', 's1', 'ws', 443, 'x');
  const pinned = { [groupKey(old)]: variantSignature(old) };
  const group = groups([profile('new', 's1', 'ws', 443, 'x')], pinned)[0];
  assert.strictEqual(choose(group, pinned, 'singbox', []), 'new');
});

test('auto picks best usable sample', () => {
  const group = groups([profile('ws', 's1', 'ws', 443, 'x'), profile('grpc', 's1', 'grpc', 443, 'x')], {})[0];
  const samples = [
    { profileId: 'ws', loss: 1, medianMs: 40 },
    { profileId: 'grpc', loss: 0, medianMs: 90 }
  ];
  assert.strictEqual(choose(group, {}, 'singbox', samples), 'grpc');
  assert.strictEqual(choose(group, {}, 'singbox', []), null);
});

test('runnable filters by engine', () => {
  const group = groups([profile('x', 's1', 'xhttp', 443, 'x'), profile('w', 's1', 'ws', 443, 'x')], {})[0];
  assert.strictEqual(runnable(group, 'singbox').length, 1);
  assert.strictEqual(runnable(group, 'xray').length, 2);
});
