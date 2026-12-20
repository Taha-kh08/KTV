'use strict';
// Resilient update feed + fast parallel downloader for KTG.
// Uses Node's http/https stack (direct connection) instead of Chromium's net
// stack, so update checks/downloads are not blocked by a broken/filtered
// Windows system proxy. All network ops retry with backoff (GitHub CDN
// sometimes resets connections mid-transfer).
// Pure Node module (no Electron) so it can be unit-tested with local servers.
const https = require('https');
const http = require('http');
const fs = require('fs');
const path = require('path');

/** Minimal leading-v tolerant semver compare. Returns -1, 0, 1. */
function semverCompare(a, b) {
  const pa = String(a || '').replace(/^v/, '').split('.').map((x) => parseInt(x, 10) || 0);
  const pb = String(b || '').replace(/^v/, '').split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da !== db) return da < db ? -1 : 1;
  }
  return 0;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const UA = 'KTG';

function isRetryable(e) {
  const m = String((e && e.message) || e || '');
  return (
    m === 'update-timeout' ||
    m === 'download-incomplete' ||
    m === 'aborted' ||
    m.startsWith('ECONN') || m.startsWith('EPIPE') || m.startsWith('EAI_AGAIN') ||
    m.startsWith('ETIMEDOUT') || m.startsWith('ESOCKETTIMEDOUT') ||
    m.startsWith('socket hang up') || m.startsWith('read ') || m.startsWith('write ') ||
    m.startsWith('http-5') || m === 'http-429' || m === 'http-403' || m === 'http-408'
  );
}

function isFatal(e) {
  const m = String((e && e.message) || e || '');
  return m === 'download-aborted' || m === 'bad-url' || m === 'redirect-limit' || m === 'range-unsupported';
}

function transportFor(u) {
  if (u.protocol === 'http:') return http;
  if (u.protocol === 'https:') return https;
  throw new Error('bad-url');
}

function abortError() {
  const e = new Error('download-aborted');
  e.code = 'download-aborted';
  return e;
}

function attachAbort(req, signal) {
  if (!signal) return () => {};
  const onAbort = () => { try { req.destroy(abortError()); } catch { /* noop */ } };
  if (signal.aborted) { onAbort(); return () => {}; }
  if (typeof signal.addEventListener === 'function') {
    signal.addEventListener('abort', onAbort, { once: true });
    return () => { try { signal.removeEventListener('abort', onAbort); } catch { /* noop */ } };
  }
  return () => {};
}

/**
 * GET a URL via Node http/https (direct, follows redirects, retries).
 * @returns Promise<Buffer>
 */
async function httpsGet(url, { timeoutMs = 15000, headers = {}, attempts = 4 } = {}) {
  let lastErr = null;
  for (let i = 1; i <= attempts; i++) {
    try {
      return await httpsGetOnce(url, timeoutMs, headers, 0);
    } catch (e) {
      lastErr = e;
      if (i === attempts || !isRetryable(e)) break;
      await sleep(600 * i);
    }
  }
  throw lastErr;
}

function httpsGetOnce(url, timeoutMs, headers, redirects) {
  return new Promise((resolve, reject) => {
    if (redirects > 5) return reject(new Error('redirect-limit'));
    let target;
    try { target = new URL(url); } catch (e) { return reject(new Error('bad-url')); }
    let mod;
    try { mod = transportFor(target); } catch (e) { return reject(e); }
    const req = mod.request(target, {
      method: 'GET',
      headers: { 'User-Agent': UA, Accept: 'application/octet-stream', ...headers },
      timeout: timeoutMs
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return resolve(httpsGetOnce(new URL(res.headers.location, target).toString(), timeoutMs, headers, redirects + 1));
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) resolve(Buffer.concat(chunks));
        else reject(new Error(`http-${res.statusCode}`));
      });
      res.on('error', reject);
      res.on('aborted', () => reject(new Error('aborted')));
    });
    req.on('timeout', () => req.destroy(new Error('update-timeout')));
    req.on('error', reject);
    req.end();
  });
}

/* ---------------- single-stream download ---------------- */

function singleDownloadOnce(url, dest, timeoutMs, onProgress, redirects, signal) {
  return new Promise((resolve, reject) => {
    if (redirects > 5) return reject(new Error('redirect-limit'));
    let target;
    try { target = new URL(url); } catch (e) { return reject(new Error('bad-url')); }
    let mod;
    try { mod = transportFor(target); } catch (e) { return reject(e); }
    let settled = false;
    let detach = () => {};
    const fail = (e) => { if (settled) return; settled = true; detach(); reject(e); };
    const req = mod.request(target, {
      method: 'GET',
      headers: { 'User-Agent': UA, Accept: 'application/octet-stream' },
      timeout: timeoutMs // idle-socket timeout
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        settled = true;
        detach();
        return resolve(singleDownloadOnce(new URL(res.headers.location, target).toString(), dest, timeoutMs, onProgress, redirects + 1, signal));
      }
      if (res.statusCode < 200 || res.statusCode >= 300) {
        res.resume();
        return fail(new Error(`http-${res.statusCode}`));
      }
      const ws = fs.createWriteStream(dest);
      let received = 0;
      const total = Number(res.headers['content-length']) || 0;
      const t0 = Date.now();
      let lastEmit = 0;
      res.on('data', (c) => {
        received += c.length;
        const now = Date.now();
        if (onProgress && now - lastEmit >= 150) {
          lastEmit = now;
          emitProgress(onProgress, received, total, received, t0, 1);
        }
      });
      res.on('aborted', () => { ws.destroy(); fail(new Error('aborted')); });
      res.on('error', (e) => { ws.destroy(); fail(e); });
      res.pipe(ws);
      ws.on('finish', () => ws.close(() => {
        if (settled) return;
        settled = true;
        detach();
        if (onProgress) emitProgress(onProgress, received, total || received, received, t0, 1);
        resolve({ bytes: received, total, connections: 1 });
      }));
      ws.on('error', (e) => { res.destroy(); fail(e); });
    });
    detach = attachAbort(req, signal);
    req.on('timeout', () => req.destroy(new Error('update-timeout')));
    req.on('error', (e) => fail(e));
    if (signal && signal.aborted) req.destroy(abortError());
    req.end();
  });
}

async function singleStreamDownload(url, dest, { timeoutMs, onProgress, attempts, signal }) {
  let lastErr = null;
  for (let i = 1; i <= attempts; i++) {
    if (signal && signal.aborted) throw abortError();
    try {
      return await singleDownloadOnce(url, dest, timeoutMs, onProgress, 0, signal);
    } catch (e) {
      lastErr = e;
      if (signal && signal.aborted) throw abortError();
      try { fs.unlinkSync(dest); } catch { /* nothing to clean */ }
      if (i === attempts || !isRetryable(e)) break;
      await sleep(800 * i);
    }
  }
  throw lastErr;
}

/* ---------------- progress helper ---------------- */

function emitProgress(onProgress, bytes, total, sessionBytes, t0, connections, samples) {
  const now = Date.now();
  let speedBps = 0;
  if (samples) {
    samples.push({ t: now, b: sessionBytes });
    while (samples.length > 2 && now - samples[0].t > 3000) samples.shift();
    const oldest = samples[0];
    const dt = (now - oldest.t) / 1000;
    if (dt > 0.05) speedBps = Math.max(0, (sessionBytes - oldest.b) / dt);
  } else {
    const dt = (now - t0) / 1000;
    if (dt > 0.05) speedBps = Math.max(0, sessionBytes / dt);
  }
  const percent = total > 0 ? Math.max(0, Math.min(100, (bytes / total) * 100)) : 0;
  const etaSec = speedBps > 0 && total > 0 ? Math.max(0, (total - bytes) / speedBps) : null;
  onProgress(bytes, total, { percent, speedBps, etaSec, connections: connections || 1 });
}

/* ---------------- parallel Range downloader ---------------- */

const DEFAULT_CHUNK_SIZE = 2 * 1024 * 1024; // 2 MiB slices: small enough for work stealing + resume
const DEFAULT_CONNECTIONS = 8;
const MIN_MULTI_BYTES = 2 * 1024 * 1024;

function defaultConnections(total) {
  if (!Number.isFinite(total) || total <= MIN_MULTI_BYTES) return 1;
  return DEFAULT_CONNECTIONS;
}

// GET Range: bytes=0-0 following redirects; reports whether ranges are
// supported and the total size. Resolves quickly after headers (body aborted).
function probeRangeOnce(url, { timeoutMs, signal }, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 5) return reject(new Error('redirect-limit'));
    let target;
    try { target = new URL(url); } catch (e) { return reject(new Error('bad-url')); }
    let mod;
    try { mod = transportFor(target); } catch (e) { return reject(e); }
    let settled = false;
    let detach = () => {};
    const done = (fn, v) => {
      if (settled) return;
      settled = true;
      detach();
      clearTimeout(guard);
      fn(v);
    };
    const req = mod.request(target, {
      method: 'GET',
      headers: { 'User-Agent': UA, Accept: 'application/octet-stream', Range: 'bytes=0-0' },
      timeout: timeoutMs
    }, (res) => {
      res.on('error', () => {});
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        detach();
        clearTimeout(guard);
        if (settled) return;
        settled = true;
        return resolve(probeRangeOnce(new URL(res.headers.location, target).toString(), { timeoutMs, signal }, redirects + 1));
      }
      if (res.statusCode === 206) {
        const m = String(res.headers['content-range'] || '').match(/bytes\s+\d+-\d+\/(\d+)/i);
        const total = m ? Number(m[1]) : 0;
        res.destroy();
        if (total > 0) return done(resolve, { range: true, total, url });
        return done(resolve, { range: false, total: 0, url });
      }
      if (res.statusCode === 200) {
        const total = Number(res.headers['content-length']) || 0;
        res.destroy();
        return done(resolve, { range: false, total, url });
      }
      res.resume();
      done(reject, new Error(`http-${res.statusCode}`));
    });
    const guard = setTimeout(() => { try { req.destroy(); } catch { /* noop */ } done(reject, new Error('update-timeout')); }, Math.max(1000, timeoutMs));
    detach = attachAbort(req, signal);
    req.on('timeout', () => req.destroy(new Error('update-timeout')));
    req.on('error', (e) => done(reject, e));
    if (signal && signal.aborted) req.destroy(abortError());
    req.end();
  });
}

async function probeRange(url, { timeoutMs, signal, attempts = 4 }) {
  let lastErr = null;
  for (let i = 1; i <= attempts; i++) {
    try {
      return await probeRangeOnce(url, { timeoutMs, signal });
    } catch (e) {
      lastErr = e;
      if ((signal && signal.aborted) || i === attempts || !isRetryable(e) || isFatal(e)) break;
      await sleep(500 * i);
    }
  }
  if (signal && signal.aborted) throw abortError();
  throw lastErr;
}

function fileSizeSafe(file) {
  try {
    const st = fs.statSync(file);
    return st.isFile() ? st.size : 0;
  } catch {
    return 0;
  }
}

// One HTTP Range request for a chunk, appending to its part file. Redirects
// are followed per request (the signed CDN URL can expire during a long
// download, while the original release URL stays valid).
function fetchChunkOnce({ url, part, start, end, have, expectedSize, timeoutMs, onData, signal }, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 5) return reject(new Error('redirect-limit'));
    let target;
    try { target = new URL(url); } catch (e) { return reject(new Error('bad-url')); }
    let mod;
    try { mod = transportFor(target); } catch (e) { return reject(e); }
    const from = start + have;
    let settled = false;
    let detach = () => {};
    let ws = null;
    const fail = (e) => {
      if (settled) return;
      settled = true;
      detach();
      // end() instead of destroy(): buffered bytes already received stay valid
      // and reach disk, so the resume offset (reconciled from the part file)
      // never skips or duplicates bytes
      try { if (ws) ws.end(); } catch { /* noop */ }
      reject(e);
    };
    const req = mod.request(target, {
      method: 'GET',
      headers: { 'User-Agent': UA, Accept: 'application/octet-stream', Range: `bytes=${from}-${end}` },
      timeout: timeoutMs
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        if (settled) return;
        settled = true;
        detach();
        return resolve(fetchChunkOnce({
          url: new URL(res.headers.location, target).toString(), part, start, end, have,
          expectedSize, timeoutMs, onData, signal
        }, redirects + 1));
      }
      if (res.statusCode === 416) {
        res.resume();
        return fail(new Error('download-incomplete'));
      }
      if (res.statusCode !== 206 && res.statusCode !== 200) {
        res.resume();
        return fail(new Error(`http-${res.statusCode}`));
      }
      if (res.statusCode === 200) {
        // Range was ignored for a sub-range request: refusing avoids writing
        // unaligned bytes at a wrong offset.
        res.resume();
        return fail(new Error('range-unsupported'));
      }
      const cr = String(res.headers['content-range'] || '').match(/bytes\s+(\d+)-(\d+)\/(\d+|\*)/i);
      if (!cr || Number(cr[1]) !== from) {
        res.resume();
        return fail(new Error('download-incomplete'));
      }
      ws = fs.createWriteStream(part, { flags: have > 0 ? 'a' : 'w' });
      let written = 0;
      res.on('data', (c) => {
        if (settled) return;
        written += c.length;
        onData(c.length);
        if (have + written > expectedSize) {
          // server sent more than requested; stop before corrupting the file
          req.destroy();
          fail(new Error('download-incomplete'));
        }
      });
      res.on('aborted', () => fail(new Error('aborted')));
      res.on('error', (e) => fail(e));
      ws.on('error', (e) => { res.destroy(); fail(e); });
      ws.on('finish', () => ws.close(() => {
        if (settled) return;
        settled = true;
        detach();
        resolve({ received: written });
      }));
      res.pipe(ws);
    });
    detach = attachAbort(req, signal);
    req.on('timeout', () => req.destroy(new Error('update-timeout')));
    req.on('error', (e) => fail(e));
    if (signal && signal.aborted) req.destroy(abortError());
    req.end();
  });
}

function loadChunkMeta(partsDir) {
  try {
    const meta = JSON.parse(fs.readFileSync(path.join(partsDir, 'meta.json'), 'utf8'));
    if (meta && meta.v === 1 && Number.isInteger(meta.total) && Number.isInteger(meta.chunkSize)) return meta;
  } catch { /* no usable meta */ }
  return null;
}

async function parallelRangeDownload(url, dest, total, {
  timeoutMs, onProgress, attempts, connections, chunkSize, signal, progressIntervalMs = 150
}) {
  const partsDir = `${dest}.parts`;
  const cs = Math.max(256 * 1024, Math.min(Number(chunkSize) || DEFAULT_CHUNK_SIZE, total));
  let meta = loadChunkMeta(partsDir);
  if (!meta || meta.url !== url || meta.total !== total || meta.chunkSize !== cs) {
    fs.rmSync(partsDir, { recursive: true, force: true });
    fs.mkdirSync(partsDir, { recursive: true });
    meta = { v: 1, url, total, chunkSize: cs };
    fs.writeFileSync(path.join(partsDir, 'meta.json'), JSON.stringify(meta), 'utf8');
  } else {
    fs.mkdirSync(partsDir, { recursive: true });
  }

  const chunks = [];
  let index = 0;
  for (let start = 0; start < total; start += cs, index++) {
    const end = Math.min(total - 1, start + cs - 1);
    chunks.push({
      index,
      start,
      end,
      size: end - start + 1,
      part: path.join(partsDir, `chunk-${String(index).padStart(4, '0')}.part`)
    });
  }
  let bytesDone = 0;
  for (const ch of chunks) {
    const have = fileSizeSafe(ch.part);
    if (have > ch.size) {
      try { fs.unlinkSync(ch.part); } catch { /* noop */ }
      ch.have = 0;
    } else {
      ch.have = have;
      bytesDone += have;
    }
  }

  const workerCount = Math.max(1, Math.min(Number(connections) || defaultConnections(total), chunks.length));
  const poolAbort = new AbortController();
  const external = signal;
  let externalAborted = false;
  const onExternalAbort = () => { externalAborted = true; try { poolAbort.abort(); } catch { /* noop */ } };
  if (external) {
    if (external.aborted) onExternalAbort();
    else if (typeof external.addEventListener === 'function') external.addEventListener('abort', onExternalAbort, { once: true });
  }

  const t0 = Date.now();
  let sessionBytes = 0;
  let lastEmit = 0;
  const samples = [];
  const emit = (force) => {
    if (typeof onProgress !== 'function') return;
    const now = Date.now();
    if (!force && now - lastEmit < progressIntervalMs) return;
    lastEmit = now;
    emitProgress(onProgress, bytesDone, total, sessionBytes, t0, workerCount, samples);
  };
  emit(true);

  const onData = (n) => {
    bytesDone += n;
    sessionBytes += n;
    emit(false);
  };

  let next = 0;
  const worker = async () => {
    while (!poolAbort.signal.aborted) {
      const i = next++;
      if (i >= chunks.length) return;
      const ch = chunks[i];
      let have = ch.have;
      // Reconcile our optimistic in-memory byte counter with what actually
      // reached disk (a dropped socket can lose buffered bytes).
      const reconcile = () => {
        let onDisk = fileSizeSafe(ch.part);
        if (onDisk > ch.size) {
          try { fs.unlinkSync(ch.part); } catch { /* noop */ }
          onDisk = 0;
        }
        bytesDone += onDisk - have;
        have = onDisk;
        ch.have = have;
        return onDisk;
      };
      let failures = 0;
      while (have < ch.size) {
        if (poolAbort.signal.aborted) throw abortError();
        try {
          const res = await fetchChunkOnce({
            url,
            part: ch.part,
            start: ch.start,
            end: ch.end,
            have,
            expectedSize: ch.size,
            timeoutMs,
            signal: poolAbort.signal,
            onData: (n) => { have += n; onData(n); }
          });
          reconcile();
          if (have >= ch.size) break;
          // short body (connection dropped cleanly): retry from what we have
          if (res.received > 0) failures = 0;
          failures++;
          if (failures >= attempts) throw new Error('download-incomplete');
          await sleep(Math.min(4000, 300 * failures));
        } catch (e) {
          if (poolAbort.signal.aborted) throw abortError();
          // let the part file finish flushing queued writes before reading
          // back its real size for the resume offset
          await sleep(25);
          reconcile();
          if (isFatal(e)) throw e;
          // HTTP statuses that retrying cannot fix (404/401/410...) must fail
          // fast instead of burning all attempts with backoff
          const em = String((e && e.message) || '');
          if (/^http-4/.test(em) && !isRetryable(e)) throw e;
          failures++;
          if (failures >= attempts) throw e;
          await sleep(Math.min(5000, 400 * Math.pow(2, failures - 1)));
        }
      }
    }
  };

  let firstError = null;
  // a fatal worker failure aborts the whole pool right away; otherwise the
  // other workers would keep retrying/hanging until their own timeouts expire
  const runWorker = () => worker().catch((e) => {
    const m = String((e && e.message) || '');
    if (m !== 'download-aborted' && !poolAbort.signal.aborted) {
      try { poolAbort.abort(); } catch { /* noop */ }
    }
    throw e;
  });
  try {
    const results = await Promise.allSettled(Array.from({ length: workerCount }, runWorker));
    for (const r of results) {
      if (r.status === 'rejected') {
        const reason = r.reason || new Error('download-failed');
        const m = String(reason.message || '');
        if (!firstError || (firstError.message === 'download-aborted' && m !== 'download-aborted')) {
          firstError = reason;
        }
        if (m !== 'download-aborted' && !poolAbort.signal.aborted) {
          try { poolAbort.abort(); } catch { /* noop */ }
        }
      }
    }
    if (externalAborted) throw abortError();
    if (firstError) throw firstError;
  } finally {
    if (external && typeof external.removeEventListener === 'function') {
      try { external.removeEventListener('abort', onExternalAbort); } catch { /* noop */ }
    }
  }
  emit(true);

  // every part must be complete before assembling into the real .part file
  for (const ch of chunks) {
    if (fileSizeSafe(ch.part) !== ch.size) throw new Error('download-incomplete');
  }
  fs.rmSync(dest, { force: true });
  // assemble through one file handle (sequential appends); a single buffered
  // write stream piped 70+ times would pile up listeners on the same emitter
  const fsp = fs.promises;
  let handle = null;
  try {
    handle = await fsp.open(dest, 'w');
    for (const ch of chunks) {
      const buf = await fsp.readFile(ch.part);
      if (buf.length !== ch.size) throw new Error('download-incomplete');
      await handle.writeFile(buf);
    }
    await handle.close();
    handle = null;
  } catch (e) {
    if (handle) { try { await handle.close(); } catch { /* noop */ } }
    try { fs.unlinkSync(dest); } catch { /* noop */ }
    throw e;
  }
  if (fileSizeSafe(dest) !== total) {
    try { fs.unlinkSync(dest); } catch { /* noop */ }
    throw new Error('download-size-mismatch');
  }
  fs.rmSync(partsDir, { recursive: true, force: true });
  return { bytes: total, total, connections: workerCount };
}

/**
 * Download to a file, preferring a parallel HTTP Range transfer (resumable
 * per-chunk parts, redirects handled per request) and falling back to a plain
 * single stream when the server does not support ranges.
 * @returns Promise<{ bytes:number, total:number, connections:number }>
 * onProgress(bytes, total, { percent, speedBps, etaSec, connections })
 */
async function httpsDownload(url, dest, {
  timeoutMs = 60000, onProgress, attempts = 6, connections, signal, chunkSize, progressIntervalMs = 150
} = {}) {
  if (signal && signal.aborted) throw abortError();
  let probe = null;
  try {
    probe = await probeRange(url, { timeoutMs: Math.min(Math.max(timeoutMs, 5000), 20000), signal });
  } catch (e) {
    if (signal && signal.aborted) throw abortError();
    if (isFatal(e)) throw e;
    // probing failed (e.g. server rejects Range weirdly): plain stream still
    // gets its own retries below
    probe = null;
  }
  const wanted = connections != null ? Number(connections) : (probe && probe.range ? defaultConnections(probe.total) : 1);
  if (probe && probe.range && probe.total > 0 && wanted > 1) {
    try {
      return await parallelRangeDownload(url, dest, probe.total, {
        timeoutMs, onProgress, attempts: Math.max(2, attempts), connections: wanted,
        chunkSize, signal, progressIntervalMs
      });
    } catch (e) {
      const m = String((e && e.message) || '');
      if (m === 'range-unsupported' && !(signal && signal.aborted)) {
        try { fs.rmSync(`${dest}.parts`, { recursive: true, force: true }); } catch { /* noop */ }
        return singleStreamDownload(url, dest, { timeoutMs, onProgress, attempts: Math.max(1, attempts), signal });
      }
      throw e;
    }
  }
  return singleStreamDownload(url, dest, { timeoutMs, onProgress, attempts: Math.max(1, attempts), signal });
}

/** Extract version + sha512 from a canonical latest.yml body. */
function parseLatestYml(body) {
  const text = String(body || '');
  const ver = (text.match(/^version:\s*(\S+)/m) || [])[1] || '';
  let sha512 = (text.match(/^sha512:\s*(\S+)/m) || [])[1] || '';
  if (!sha512) {
    const m = text.match(/- url:\s*(\S+)[\s\S]*?sha512:\s*(\S+)/);
    if (m && m[1] && m[2]) sha512 = m[2];
  }
  return { version: ver, sha512 };
}

/**
 * Fetch the latest release metadata from the GitHub feed.
 * @returns Promise<{ version:string, sha512:string, setupUrl:string,
 *   portableUrl:string, releaseUrl:string }>
 */
async function fetchLatestRelease({ owner = 'Taha-kh08', repo = 'KTV', token = '' } = {}) {
  const headers = { 'User-Agent': UA, Accept: 'application/vnd.github+json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const apiUrl = `https://api.github.com/repos/${owner}/${repo}/releases/latest`;
  const raw = await httpsGet(apiUrl, { timeoutMs: 12000, headers });
  const data = JSON.parse(raw.toString('utf8'));
  const tagVersion = String(data.tag_name || '').replace(/^v/, '');
  const assets = (data.assets || []).map((a) => ({
    name: a.name,
    url: a.browser_download_url || a.url,
    size: Number(a.size) || 0
  }));
  const latestYml = assets.find((a) => a.name === 'latest.yml');
  let version = tagVersion;
  let sha512 = '';
  if (latestYml) {
    try {
      const yml = parseLatestYml(await httpsGet(latestYml.url, { timeoutMs: 12000, headers: { Accept: 'application/octet-stream' } }));
      if (yml.version) version = yml.version;
      sha512 = yml.sha512;
    } catch { /* keep tag version / empty sha512 */ }
  }
  const setup = assets.find((a) => /^KTG-Setup-.*\.exe$/.test(a.name));
  const portable = assets.find((a) => /^KTG-Portable-.*\.exe$/.test(a.name));
  const notes = String(data.body || '').trim();
  return {
    version,
    sha512,
    setupUrl: setup ? setup.url : '',
    portableUrl: portable ? portable.url : '',
    setupSize: setup ? setup.size : 0,
    portableSize: portable ? portable.size : 0,
    releaseName: String(data.name || data.tag_name || ''),
    releaseNotes: notes.length > 8000 ? notes.slice(0, 8000) + '…' : notes,
    publishedAt: data.published_at || '',
    releaseUrl: data.html_url || `https://github.com/${owner}/${repo}/releases/latest`
  };
}

module.exports = { semverCompare, httpsGet, httpsDownload, parseLatestYml, fetchLatestRelease };
