'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { SingBoxCore } = require('../src/core');

async function fixture(t, handler) {
  const server = http.createServer(handler);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const core = new SingBoxCore('', '');
  core.clashPort = server.address().port;
  return core;
}

test('session totals use cumulative core bytes, including completed connections', async t => {
  const core = await fixture(t, (req, res) => {
    assert.equal(req.url, '/connections');
    res.end(JSON.stringify({ uploadTotal: 1048576, downloadTotal: 7340032, connections: [] }));
  });
  assert.deepEqual(await core.trafficTotals(), { up: 1048576, down: 7340032 });
  assert.deepEqual(await core.trafficTotals(), { up: 1048576, down: 7340032 });
});

test('session totals reject malformed, negative and nonnumeric counters', async t => {
  for (const value of [null, {}, { uploadTotal: -1, downloadTotal: 10 },
    { uploadTotal: '10', downloadTotal: 20 }, { uploadTotal: 1, downloadTotal: null }]) {
    const core = await fixture(t, (_req, res) => res.end(JSON.stringify(value)));
    await assert.rejects(() => core.trafficTotals());
  }
});

test('session total requests support cancellation and HTTP failures', async t => {
  const core = await fixture(t, (_req, res) => { res.writeHead(503); res.end('{}'); });
  await assert.rejects(() => core.trafficTotals());
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(() => core.trafficTotals(controller.signal));
});

function usageContext(trafficTotals) {
  const source = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  const lifecycle = source.slice(source.indexOf('function stopTrafficStream()'), source.indexOf('async function probeLatency()'));
  const events = [];
  const context = vm.createContext({ core: { running: true, trafficTotals },
    status: 'connected', trafficSession: 1, sessionUsage: { up: 0, down: 0 },
    send: (channel, payload) => events.push({ channel, payload }) });
  vm.runInContext(lifecycle, context);
  return { context, events, refresh: signal => context.refreshSessionUsage(signal) };
}

test('main usage survives repeated rates, API failures and out-of-order replies', async () => {
  let totals = { up: 4096, down: 8192 };
  const { context, refresh } = usageContext(async () => {
    if (!totals) throw new Error('offline');
    return totals;
  });
  await refresh();
  await refresh();
  totals = { up: 1, down: 2 };
  await refresh();
  totals = null;
  await refresh();
  assert.equal(context.sessionUsage.up, 4096);
  assert.equal(context.sessionUsage.down, 8192);
});

test('late counter replies cannot enter a new or disconnected session', async () => {
  for (const changed of ['trafficSession += 1', 'status = "disconnected"']) {
    let reply;
    const { context, events, refresh } = usageContext(() => new Promise(resolve => { reply = resolve; }));
    const pending = refresh();
    vm.runInContext(changed, context);
    reply({ up: 1024, down: 2048 });
    await pending;
    assert.equal(context.sessionUsage.up, 0);
    assert.equal(events.length, 0);
  }
});

test('aborted usage reads leave the last measured totals intact', async () => {
  let reply;
  const { context, events, refresh } = usageContext(() => new Promise(resolve => { reply = resolve; }));
  const controller = new AbortController();
  const pending = refresh(controller.signal);
  controller.abort();
  reply({ up: 1024, down: 2048 });
  await pending;
  assert.equal(context.sessionUsage.down, 0);
  assert.equal(events.length, 0);
});
