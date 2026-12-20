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
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const core = new SingBoxCore('', '');
  core.clashPort = server.address().port;
  const controller = new AbortController();
  t.after(() => {
    controller.abort();
    server.closeAllConnections();
    server.close();
  });
  return { server, core, controller };
}

function deadline(promise, ms = 2200) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('traffic deadline')), ms); })
  ]).finally(() => clearTimeout(timer));
}

test('traffic parses split samples and preserves constant rates', async (t) => {
  const { core, controller } = await fixture(t, (_req, res) => {
    res.writeHead(200);
    res.write('{"up":4096,');
    res.write('"down":8192}\ninvalid\n{"up":4096,"down":8192}\n');
  });
  const samples = [];
  await deadline(new Promise((resolve) => core.streamTraffic((sample) => {
    samples.push(sample);
    if (samples.length === 2) resolve();
  }, () => {}, controller.signal)));
  assert.deepEqual(samples, [{ up: 4096, down: 8192 }, { up: 4096, down: 8192 }]);
});

test('main traffic lifecycle passes a cancellable signal and closes the stream', async (t) => {
  let closed;
  const didClose = new Promise((resolve) => { closed = resolve; });
  const { core } = await fixture(t, (_req, res) => {
    res.writeHead(200);
    res.write('{"up":1,"down":2}\n');
    res.on('close', closed);
  });
  const source = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  const lifecycle = source.slice(source.indexOf('function stopTrafficStream()'), source.indexOf('async function probeLatency()'));
  let received;
  const didReceive = new Promise((resolve) => { received = resolve; });
  const context = vm.createContext({ core, AbortController, send: received, trafficAbort: null,
    sessionUsage: null, trafficSession: 0, status: 'connected' });
  vm.runInContext(lifecycle + '\nstartTrafficStream();', context);
  t.after(() => vm.runInContext('stopTrafficStream();', context));
  await deadline(didReceive);
  vm.runInContext('stopTrafficStream();', context);
  await deadline(didClose);
});

test('traffic reconnects when a response is cut off mid-stream', async (t) => {
  let requests = 0;
  const { core, controller } = await fixture(t, (_req, res) => {
    requests++;
    res.writeHead(200);
    res.write(JSON.stringify({ up: requests, down: 8192 }) + '\n');
    if (requests === 1) setImmediate(() => res.destroy());
  });
  const samples = [];
  await deadline(new Promise((resolve) => core.streamTraffic((sample) => {
    samples.push(sample);
    if (sample.up === 2) resolve();
  }, () => {}, controller.signal)));
  assert.equal(samples.at(-1).up, 2);
});
