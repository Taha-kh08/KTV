'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { httpsDownload, semverCompare, parseLatestYml } = require('../src/updates.js');

const TMP_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'ktg-upd-test-'));
process.on('exit', () => { try { fs.rmSync(TMP_ROOT, { recursive: true, force: true }); } catch { /* noop */ } });

function makeData(size) {
  const buf = Buffer.allocUnsafe(size);
  for (let i = 0; i < size; i++) buf[i] = (i * 31 + 7) & 255;
  return buf;
}

function tmpDest(name) {
  return path.join(TMP_ROOT, `${Date.now()}-${Math.random().toString(36).slice(2)}-${name}`);
}

// Small configurable file server: Range support, forced socket drops,
// delayed ranges, and redirects.
function startServer(data, opts = {}) {
  const requests = [];
  const pendingDrops = new Set(opts.dropOnceStarts || []);
  const sockets = new Set();
  const server = http.createServer((req, res) => {
    if (req.url === '/redirect') {
      requests.push({ url: req.url, range: req.headers.range || null });
      res.writeHead(302, { Location: '/file.bin' });
      res.end();
      return;
    }
    const range = req.headers.range || null;
    requests.push({ url: req.url, range, at: Date.now() });
    const m = /bytes=(\d+)-(\d+)/.exec(range || '');
    if (opts.ignoreRange || !m) {
      res.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Content-Length': String(data.length)
      });
      res.end(data);
      return;
    }
    const start = Number(m[1]);
    const end = Math.min(Number(m[2]), data.length - 1);
    if (opts.failFrom != null && start >= opts.failFrom && !opts._failedOnce) {
      opts._failedOnce = true;
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('not found');
      return;
    }
    if (opts.hangFrom != null && start >= opts.hangFrom) {
      // hold the connection open without answering (until aborted/closed)
      const t = setTimeout(() => { try { res.destroy(); } catch { /* noop */ } }, 30000);
      res.on('close', () => clearTimeout(t));
      return;
    }
    const slice = data.subarray(start, end + 1);
    res.writeHead(206, {
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(slice.length),
      'Content-Range': `bytes ${start}-${end}/${data.length}`
    });
    if (pendingDrops.has(start) && slice.length > 16) {
      pendingDrops.delete(start);
      const half = Math.floor(slice.length / 2);
      res.write(slice.subarray(0, half));
      setTimeout(() => { try { res.socket.destroy(); } catch { /* noop */ } }, 20);
      return;
    }
    res.end(slice);
  });
  server.on('connection', (s) => {
    sockets.add(s);
    s.on('close', () => sockets.delete(s));
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        url: `http://127.0.0.1:${port}/file.bin`,
        redirectUrl: `http://127.0.0.1:${port}/redirect`,
        requests,
        close: () => new Promise((done) => {
          for (const s of sockets) { try { s.destroy(); } catch { /* noop */ } }
          server.close(() => done());
        })
      });
    });
  });
}

test('parallel Range download recovers from a dropped chunk and resumes the rest', async () => {
  const data = makeData(3 * 1024 * 1024 + 12345); // non-aligned total
  const CHUNK = 256 * 1024;
  const srv = await startServer(data, { dropOnceStarts: [0, CHUNK * 3] });
  const dest = tmpDest('parallel.bin');
  const progress = [];
  try {
    const result = await httpsDownload(srv.url, dest, {
      connections: 4,
      chunkSize: CHUNK,
      progressIntervalMs: 0,
      timeoutMs: 15000,
      onProgress: (bytes, total, meta) => progress.push({ bytes, total, ...meta })
    });
    assert.equal(result.bytes, data.length);
    assert.equal(result.total, data.length);
    assert.equal(result.connections, 4);
    assert.deepEqual(fs.readFileSync(dest), data);
    assert.equal(fs.existsSync(`${dest}.parts`), false, 'chunk parts are cleaned up after assembly');
    assert.equal(fs.existsSync(dest), true);

    // probe + ranged requests parsed into [start, end] byte offsets
    const rangeReqs = srv.requests
      .filter((r) => r.range && r.range !== 'bytes=0-0')
      .map((r) => {
        const m = /^bytes=(\d+)-(\d+)$/.exec(r.range);
        return { start: Number(m[1]), end: Number(m[2]) };
      });
    const inChunk = (idx) => rangeReqs
      .filter((r) => r.start >= idx * CHUNK && r.start < (idx + 1) * CHUNK)
      .sort((a, b) => a.start - b.start);
    const chunk0 = inChunk(0);
    assert.equal(chunk0.length, 2, 'chunk 0 was re-requested once after the drop, never from scratch');
    assert.equal(chunk0[0].start, 0);
    assert.ok(chunk0[1].start > 0, 'retry resumes from the bytes already on disk');
    const chunk3 = inChunk(3);
    assert.equal(chunk3.length, 2, 'second dropped chunk resumed the same way');
    assert.equal(chunk3[0].start, CHUNK * 3);
    assert.ok(chunk3[1].start > CHUNK * 3);

    // progress payload contract used by the update view
    assert.ok(progress.length >= 2);
    const last = progress[progress.length - 1];
    for (const p of progress) {
      assert.equal(typeof p.percent, 'number');
      assert.equal(typeof p.speedBps, 'number');
      assert.ok(p.etaSec === null || typeof p.etaSec === 'number');
      assert.equal(p.connections, 4);
      assert.ok(p.percent >= 0 && p.percent <= 100);
      assert.equal(p.total, data.length);
    }
    assert.equal(last.bytes, data.length);
    assert.equal(last.percent, 100);
    assert.ok(last.etaSec === 0 || last.etaSec === null);
  } finally {
    await srv.close();
  }
});

test('falls back to a single stream when the server ignores Range', async () => {
  const data = makeData(2 * 1024 * 1024 + 777);
  const srv = await startServer(data, { ignoreRange: true });
  const dest = tmpDest('single.bin');
  const progress = [];
  try {
    const result = await httpsDownload(srv.url, dest, {
      timeoutMs: 15000,
      progressIntervalMs: 0,
      onProgress: (bytes, total, meta) => progress.push({ bytes, total, ...meta })
    });
    assert.equal(result.connections, 1);
    assert.equal(result.bytes, data.length);
    assert.equal(result.total, data.length);
    assert.deepEqual(fs.readFileSync(dest), data);
    assert.ok(progress.length >= 1);
    assert.equal(progress[progress.length - 1].connections, 1);
    assert.equal(progress[progress.length - 1].bytes, data.length);
    assert.equal(progress[progress.length - 1].percent, 100);
    // no parallel chunk requests were issued
    const chunkReqs = srv.requests.filter((r) => r.range && r.range !== 'bytes=0-0');
    assert.equal(chunkReqs.length, 0);
  } finally {
    await srv.close();
  }
});

test('single-stream download follows redirects (small files skip the Range probe)', async () => {
  const data = makeData(180 * 1024);
  const srv = await startServer(data, {});
  const dest = tmpDest('redirect.bin');
  try {
    const result = await httpsDownload(srv.redirectUrl, dest, { timeoutMs: 15000 });
    assert.equal(result.connections, 1);
    assert.equal(result.bytes, data.length);
    assert.deepEqual(fs.readFileSync(dest), data);
    const urls = srv.requests.map((r) => r.url);
    assert.deepEqual(urls.slice(0, 2), ['/redirect', '/file.bin']);
    // the Range probe reports a small file, so the transfer itself is a plain
    // full-body GET: no ranged chunk fetches follow
    const chunkReqs = srv.requests.filter((r) => r.range && r.range !== 'bytes=0-0');
    assert.equal(chunkReqs.length, 0);
    const plain = srv.requests.filter((r) => !r.range).map((r) => r.url);
    assert.deepEqual(plain, ['/redirect', '/file.bin']);
  } finally {
    await srv.close();
  }
});

test('abort rejects with download-aborted and leaves no final file', async () => {
  const data = makeData(3 * 1024 * 1024);
  const CHUNK = 256 * 1024;
  const srv = await startServer(data, { hangFrom: CHUNK });
  const dest = tmpDest('abort.bin');
  const ac = new AbortController();
  try {
    await assert.rejects(
      () => httpsDownload(srv.url, dest, {
        connections: 2,
        chunkSize: CHUNK,
        timeoutMs: 15000,
        progressIntervalMs: 0,
        signal: ac.signal,
        onProgress: (bytes) => { if (bytes >= CHUNK && !ac.signal.aborted) ac.abort(); }
      }),
      (e) => e && e.message === 'download-aborted'
    );
    assert.equal(fs.existsSync(dest), false);
  } finally {
    await srv.close();
  }
});

test('a fatal chunk failure aborts the other in-flight chunks immediately', async () => {
  const data = makeData(3 * 1024 * 1024);
  const CHUNK = 256 * 1024;
  // chunk 1 hangs on the server, chunk 2 answers 404 (not retryable) right away
  const srv = await startServer(data, { hangFrom: CHUNK, failFrom: CHUNK * 2 });
  const dest = tmpDest('failfast.bin');
  const t0 = Date.now();
  try {
    await assert.rejects(
      () => httpsDownload(srv.url, dest, {
        connections: 4,
        chunkSize: CHUNK,
        timeoutMs: 15000,
        attempts: 6,
        progressIntervalMs: 0
      }),
      (e) => e && e.message === 'http-404'
    );
    const elapsed = Date.now() - t0;
    assert.ok(elapsed < 5000, `pool should abort instead of waiting on the hanging chunk (took ${elapsed} ms)`);
    assert.equal(fs.existsSync(dest), false, 'no final file is assembled after a failure');
  } finally {
    await srv.close();
  }
});

test('a second run resumes completed chunks from the parts directory', async () => {
  const data = makeData(3 * 1024 * 1024);
  const CHUNK = 256 * 1024;
  const url = { current: '' };
  const first = await startServer(data, { hangFrom: CHUNK * 2 });
  url.current = first.url;
  const dest = tmpDest('resume.bin');
  const ac = new AbortController();
  try {
    await assert.rejects(
      () => httpsDownload(first.url, dest, {
        connections: 2,
        chunkSize: CHUNK,
        timeoutMs: 15000,
        progressIntervalMs: 0,
        signal: ac.signal,
        onProgress: (bytes) => { if (bytes >= CHUNK * 2 && !ac.signal.aborted) ac.abort(); }
      }),
      (e) => e && e.message === 'download-aborted'
    );
  } finally {
    await first.close();
  }
  // give the aborted write streams a beat to flush their part files
  await new Promise((r) => setTimeout(r, 120));
  const partsDir = `${dest}.parts`;
  assert.equal(fs.existsSync(partsDir), true, 'parts directory survives an aborted transfer');
  const meta = JSON.parse(fs.readFileSync(path.join(partsDir, 'meta.json'), 'utf8'));
  assert.equal(meta.url, url.current);
  assert.equal(meta.total, data.length);
  assert.equal(meta.chunkSize, CHUNK);

  const second = await startServer(data, {});
  try {
    // same URL string is impossible after re-listening on a new port, so point
    // the meta check at the new port by rewriting only the url field the way a
    // real restart would keep it (same release URL across restarts)
    const metaPath = path.join(partsDir, 'meta.json');
    meta.url = second.url;
    fs.writeFileSync(metaPath, JSON.stringify(meta), 'utf8');
    const result = await httpsDownload(second.url, dest, {
      connections: 2,
      chunkSize: CHUNK,
      timeoutMs: 15000,
      progressIntervalMs: 0
    });
    assert.equal(result.bytes, data.length);
    assert.deepEqual(fs.readFileSync(dest), data);
    assert.equal(fs.existsSync(partsDir), false);
    // completed chunks (0 and 1) were not downloaded again
    const rangeReqs = second.requests.filter((r) => r.range && r.range !== 'bytes=0-0');
    const startOffsets = rangeReqs.map((r) => Number(/^bytes=(\d+)-/.exec(r.range)[1]));
    assert.ok(!startOffsets.some((off) => off < CHUNK * 2), `no re-fetch of completed chunks, got ${startOffsets}`);
    assert.ok(startOffsets.includes(CHUNK * 2));
  } finally {
    await second.close();
  }
});

test('helpers keep their existing contract', () => {
  assert.equal(semverCompare('0.1.6', '0.1.5'), 1);
  assert.equal(semverCompare('v0.1.5', '0.1.5'), 0);
  const yml = parseLatestYml('version: 0.1.7\nfiles:\n  - url: KTG-Setup-0.1.7.exe\n    sha512: abc==\npath: KTG-Setup-0.1.7.exe\n');
  assert.deepEqual(yml, { version: '0.1.7', sha512: 'abc==' });
});
