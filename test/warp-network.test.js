'use strict';

// httpsJson robustness: a response stream that dies after the headers must
// reject with WarpError('warp-network') instead of hanging or throwing an
// uncaught error, and a normal response must still resolve.
const test = require('node:test');
const assert = require('node:assert');
const https = require('https');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');
const { nodeTransport, WarpError } = require('../src/warp');

function makeReq() {
  const req = new EventEmitter();
  req.timeoutCb = null;
  req.setTimeout = (_ms, cb) => { req.timeoutCb = cb; return req; };
  req.write = () => {};
  req.end = () => { if (req.onEnd) req.onEnd(); };
  req.destroy = (err) => process.nextTick(() => req.emit('error', err));
  return req;
}

function patchHttps(t, onRequest) {
  const orig = https.request;
  https.request = (options, cb) => {
    const req = makeReq();
    onRequest(req, cb);
    return req;
  };
  t.after(() => { https.request = orig; });
}

test('nodeTransport resolves a complete response', async (t) => {
  patchHttps(t, (req, cb) => {
    req.onEnd = () => process.nextTick(() => {
      const res = new PassThrough();
      res.statusCode = 200;
      res.complete = true;
      cb(res);
      res.end('{"ok":true}');
    });
  });
  const out = await nodeTransport('GET', 'https://api.example.test/v0a/reg', {}, null);
  assert.strictEqual(out.status, 200);
  assert.strictEqual(out.text, '{"ok":true}');
});

test('nodeTransport rejects with warp-network when the response is aborted mid-body', async (t) => {
  patchHttps(t, (req, cb) => {
    req.onEnd = () => process.nextTick(() => {
      const res = new PassThrough();
      res.statusCode = 200;
      res.complete = false;
      cb(res);
      res.write('{"partial":');
      res.emit('aborted');
    });
  });
  // the unresolved PassThrough has no 'error' listener of its own in this
  // fake; the abort listener must settle the promise without throwing
  await assert.rejects(
    () => nodeTransport('GET', 'https://api.example.test/v0a/reg', {}, null),
    (e) => e instanceof WarpError && e.code === 'warp-network'
  );
});

test('nodeTransport rejects with warp-network when the response closes incomplete', async (t) => {
  patchHttps(t, (req, cb) => {
    req.onEnd = () => process.nextTick(() => {
      const res = new PassThrough();
      res.statusCode = 200;
      res.complete = false;
      cb(res);
      res.write('{"partial":');
      res.emit('close');
    });
  });
  await assert.rejects(
    () => nodeTransport('GET', 'https://api.example.test/v0a/reg', {}, null),
    (e) => e instanceof WarpError && e.code === 'warp-network'
  );
});

test('nodeTransport maps a request error to warp-network', async (t) => {
  patchHttps(t, (req) => {
    req.onEnd = () => process.nextTick(() => req.emit('error', new Error('socket hang up')));
  });
  await assert.rejects(
    () => nodeTransport('GET', 'https://api.example.test/v0a/reg', {}, null),
    (e) => e instanceof WarpError && e.code === 'warp-network'
  );
});

test('nodeTransport maps its timeout to warp-timeout', async (t) => {
  let reqRef = null;
  patchHttps(t, (req) => { reqRef = req; });
  const pending = nodeTransport('GET', 'https://api.example.test/v0a/reg', {}, null);
  // request never ended? nodeTransport calls req.end() synchronously; the fake
  // simply never answers, so fire the timeout callback
  assert.ok(reqRef && typeof reqRef.timeoutCb === 'function');
  reqRef.timeoutCb();
  await assert.rejects(() => pending, (e) => e instanceof WarpError && e.code === 'warp-timeout');
});
