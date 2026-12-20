'use strict';

// Online speed test for KTG.
//
// Two legs:
//   direct — measured straight from the local machine (no proxy). Usable even
//            while the VPN is off.
//   vpn    — the very same measurements are tunnelled through the local
//            sing-box mixed proxy (127.0.0.1:<mixedPort>) with a plain HTTP
//            CONNECT handshake + TLS upgrade. Node's own http/https stack is
//            used throughout, so neither leg depends on the Windows system
//            proxy setting.
//
// Providers:
//   1. Cloudflare's __down/__up API (default; fastest and works directly).
//   2. LibreSpeed servers as a fallback. Some VPN exits cannot reach
//      speed.cloudflare.com at all (TLS is reset right after CONNECT), so the
//      engine probes reachable LibreSpeed servers over the exact same
//      transport and runs ping/download/upload against the best one.
//
// The download and upload runs are time-boxed and cut off once enough bytes
// have moved, so a full test is quick even on slow links.

const https = require('https');
const net = require('net');
const tls = require('tls');
const dns = require('dns');

const PING_URL = 'https://speed.cloudflare.com/__down?bytes=0';
const DOWN_URL = 'https://speed.cloudflare.com/__down?bytes=31457280'; // 30 MiB per stream
const UP_URL = 'https://speed.cloudflare.com/__up';

const LIBRE_DIR_URL = 'https://librespeed.org/backend-servers/servers.php';

// Curated, long-lived LibreSpeed servers. They are tried first (in parallel)
// and double as the offline fallback when the public directory is unreachable.
// The directory adds every other public server after these.
const FALLBACK_SERVERS = [
  {
    name: 'Frankfurt, Germany (FS IT-Systeme GmbH)',
    server: 'https://speed.fs-it.systems/',
    dlURL: 'backend/garbage.php', ulURL: 'backend/empty.php',
    pingURL: 'backend/empty.php', getIpURL: 'backend/getIP.php',
    sponsorName: 'FS IT-Systeme GmbH'
  },
  {
    name: 'Prague, Czech Republic (Turris)',
    server: 'https://librespeed.turris.cz',
    dlURL: 'backend/garbage.php', ulURL: 'backend/empty.php',
    pingURL: 'backend/empty.php', getIpURL: 'backend/getIP.php',
    sponsorName: 'Turris'
  },
  {
    name: 'Argalasti, Magnesia, Greece (Cosmote)',
    server: 'https://argalasti.skoultsos.eu/',
    dlURL: 'backend/garbage.php', ulURL: 'backend/empty.php',
    pingURL: 'backend/empty.php', getIpURL: 'backend/getIP.php',
    sponsorName: 'skoultsos.eu'
  },
  {
    name: 'Roma, Italy (GARR)',
    server: 'https://st-be-rm2.infra.garr.it',
    dlURL: 'garbage.php', ulURL: 'empty.php',
    pingURL: 'empty.php', getIpURL: 'getIP.php',
    sponsorName: 'Consortium GARR'
  },
  {
    name: 'Amsterdam, Netherlands (Sharktech)',
    server: 'https://amsspeed.sharktech.net',
    dlURL: 'backend/garbage.php', ulURL: 'backend/empty.php',
    pingURL: 'backend/empty.php', getIpURL: 'backend/getIP.php',
    sponsorName: 'Sharktech'
  },
  {
    name: 'Detroit, Michigan (RackGenius)',
    server: 'https://librespeed-dtw.rackgenius.com',
    dlURL: 'backend/garbage.php', ulURL: 'backend/empty.php',
    pingURL: 'backend/empty.php', getIpURL: 'backend/getIP.php',
    sponsorName: 'RackGenius'
  },
  {
    name: 'Grand Rapids, Michigan (RackGenius)',
    server: 'https://mispeed.rackgenius.com/',
    dlURL: 'backend/garbage.php', ulURL: 'backend/empty.php',
    pingURL: 'backend/empty.php', getIpURL: 'backend/getIP.php',
    sponsorName: 'RackGenius'
  }
];

const PING_SAMPLES = 4;
const DOWNLOAD_GOAL = 40 * 1024 * 1024; // stop the combined streams after ~40 MiB
const DOWNLOAD_MAX_MS = 8000;
const UPLOAD_BYTES = 12 * 1024 * 1024; // 12 MiB upload body
const UPLOAD_MAX_MS = 9000;
const LIBRE_UPLOAD_BYTES = 6 * 1024 * 1024; // 6 MiB is accepted by every public server
const LIBRE_PROBE_TIMEOUT_MS = 4200;
const LIBRE_PICK_BATCH = 6;
const LIBRE_PICK_MAX_CANDIDATES = 24;

class SpeedTestError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

// Cloudflare's speed API serves the plain binary only to browser-like agents;
// a custom/scanner UA gets a short HTML page instead. Chrome's UA both gets
// the binary and stays innocuous on filtered networks.
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

function round1(n) {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 10) / 10;
}

function isAborted(signal) {
  return !!(signal && signal.aborted);
}

// Opens a TLS connection to (host, port) through the local proxy at
// 127.0.0.1:proxyPort using a raw CONNECT request.
function proxyTunnel(host, port, proxyPort, signal) {
  return new Promise((resolve, reject) => {
    const sock = net.connect({ host: '127.0.0.1', port: proxyPort });
    let buf = Buffer.alloc(0);
    let settled = false;
    const out = (ok, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(guard);
      if (!ok) { try { sock.destroy(); } catch { /* noop */ } }
      if (ok) resolve(value); else reject(value);
    };
    // one hard guard for the whole CONNECT + TLS handshake: a proxy that
    // answers 200 then goes silent could otherwise hang the caller forever
    const guard = setTimeout(() => out(false, new SpeedTestError('proxy-connect-timeout')), 10000);
    sock.on('error', () => out(false, new SpeedTestError('proxy-connect-failed')));
    sock.on('data', (chunk) => {
      if (settled) return;
      buf = Buffer.concat([buf, chunk]);
      const idx = buf.indexOf('\r\n\r\n');
      if (idx < 0) return; // wait for the whole status block
      const head = buf.slice(0, idx).toString('latin1');
      if (!/^HTTP\/1\.[01] 200/i.test(head)) {
        return out(false, new SpeedTestError('proxy-connect-rejected'));
      }
      // CONNECT accepted: remove our reader (the stream pauses and keeps any
      // already-buffered TLS bytes), then upgrade that same socket in place.
      const rest = Buffer.from(buf.slice(idx + 4));
      buf = Buffer.alloc(0);
      sock.removeAllListeners('data');
      const tlsSock = tls.connect({ socket: sock, servername: host }, () => {
        if (!settled) out(true, tlsSock);
      });
      tlsSock.on('error', () => out(false, new SpeedTestError('tls-failed')));
      if (rest.length) sock.unshift(rest);
    });
    sock.on('connect', () => {
      sock.write(`CONNECT ${host}:${port} HTTP/1.1\r\nHost: ${host}:${port}\r\nProxy-Connection: keep-alive\r\n\r\n`);
    });
    if (signal) {
      const onAbort = () => out(false, new SpeedTestError('aborted'));
      if (typeof signal.addEventListener === 'function') {
        signal.addEventListener('abort', onAbort, { once: true });
        sock.once('close', () => signal.removeEventListener('abort', onAbort));
      } else if (signal.on && typeof signal.on === 'function') {
        signal.on('abort', onAbort);
      }
    }
    if (signal && signal.aborted) out(false, new SpeedTestError('aborted'));
  });
}

function makeAgent(proxyPort, signal) {
  if (!proxyPort) return undefined; // direct: use the global agent
  const agent = new https.Agent({ keepAlive: false, maxSockets: 8 });
  agent.createConnection = (options, cb) => {
    proxyTunnel(options.host, options.port || 443, proxyPort, signal)
      .then((s) => cb(null, s))
      .catch((err) => cb(err));
  };
  return agent;
}

function attachAbort(req, signal) {
  if (!signal) return;
  if (typeof signal.addEventListener === 'function') {
    const onAbort = () => { try { req.destroy(); } catch { /* noop */ } };
    signal.addEventListener('abort', onAbort, { once: true });
    req.once('close', () => signal.removeEventListener('abort', onAbort));
  }
}

// Best-effort GET returning the response body as UTF-8 text.
function httpGetText(urlStr, { proxyPort, signal, timeoutMs = 2600, headers } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    let settled = false;
    let timer = null;
    const done = (ok, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (ok) resolve(value); else reject(value);
    };
    const req = https.request({
      method: 'GET',
      hostname: u.hostname,
      port: u.port || 443,
      path: u.pathname + u.search,
      agent: makeAgent(proxyPort, signal),
      headers: { 'user-agent': USER_AGENT, accept: 'application/json', ...(headers || {}) }
    }, (res) => {
      if (res.statusCode !== 200) { res.resume(); return done(false, new Error('http-' + res.statusCode)); }
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { body += c; });
      res.on('end', () => done(true, body));
      // an aborted/closed response that never emits 'end' must not hang the caller
      res.on('aborted', () => done(false, new Error('aborted')));
      res.on('error', (err) => done(false, err));
      res.on('close', () => { if (!res.complete) done(false, new Error('aborted')); });
    });
    // hard total-duration guard: setTimeout is only an inactivity timer
    timer = setTimeout(() => req.destroy(new Error('timeout')), timeoutMs);
    req.on('error', (err) => done(false, err));
    attachAbort(req, signal);
    if (signal && signal.aborted) req.destroy(new Error('aborted'));
    req.end();
  });
}

// GET that resolves with { status, ms } once the body has been fully drained.
function httpGetTimed(urlStr, { proxyPort, signal, timeoutMs = 4200, headers } = {}) {
  return new Promise((resolve, reject) => {
    let target;
    try { target = new URL(urlStr); } catch (err) { return reject(err); }
    const t0 = Date.now();
    let settled = false;
    let timer = null;
    const done = (ok, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (ok) resolve(value); else reject(value);
    };
    const req = https.request({
      method: 'GET',
      hostname: target.hostname,
      port: target.port || 443,
      path: target.pathname + target.search,
      agent: makeAgent(proxyPort, signal),
      headers: { 'user-agent': USER_AGENT, accept: '*/*', ...(headers || {}) }
    }, (res) => {
      res.resume();
      res.on('end', () => done(true, { status: res.statusCode, ms: Date.now() - t0 }));
      res.on('aborted', () => done(false, new Error('aborted')));
      res.on('error', (err) => done(false, err));
      res.on('close', () => { if (!res.complete) done(false, new Error('aborted')); });
    });
    timer = setTimeout(() => { try { req.destroy(); } catch { /* noop */ } done(false, new Error('timeout')); }, timeoutMs);
    req.on('error', (err) => done(false, err));
    attachAbort(req, signal);
    if (signal && signal.aborted) req.destroy(new Error('aborted'));
    req.end();
  });
}

/* ---------------- Cloudflare provider ---------------- */

async function measureCloudflareServer(proxyPort, signal) {
  const host = new URL(PING_URL).hostname;
  const server = { provider: 'cloudflare', host, ip: null, city: null, country: null, countryCode: null, isp: null };
  // Cloudflare's own /meta endpoint answers over the exact transport the test
  // uses, so in VPN mode clientIp/city reflect the VPN egress (a local DNS
  // lookup + geolocation of Cloudflare's IP would always show the local ISP).
  try {
    const body = await httpGetText('https://speed.cloudflare.com/meta', {
      proxyPort,
      signal,
      timeoutMs: 3000,
      headers: {
        accept: '*/*',
        referer: 'https://speed.cloudflare.com/',
        origin: 'https://speed.cloudflare.com'
      }
    });
    const j = JSON.parse(body);
    if (j) {
      server.ip = j.clientIp || null;
      server.city = j.city || (j.colo && j.colo.city) || null;
      server.country = j.country || null;
      server.countryCode = j.country || null;
      server.isp = j.asOrganization || null;
    }
  } catch { /* meta best effort */ }
  if (!server.city && !server.isp && !server.ip) {
    // backup: local DNS + geolocation (direct leg only reflects local ISP)
    try {
      const r = await dns.promises.lookup(host, { verbatim: true });
      server.ip = r.address || null;
    } catch { /* dns best effort */ }
    if (server.ip) {
      try {
        const body = await httpGetText(`https://ipwho.is/${encodeURIComponent(server.ip)}`, { proxyPort, signal });
        const j = JSON.parse(body);
        if (j && j.success) {
          server.city = j.city || null;
          server.country = j.country || null;
          server.countryCode = j.country_code || null;
          server.isp = (j.connection && j.connection.isp) || null;
        }
      } catch { /* geo best effort */ }
    }
  }
  return server;
}

async function measureCloudflarePing(proxyPort, signal) {
  const samples = [];
  const agent = makeAgent(proxyPort, signal);
  const deadline = Date.now() + 12000;
  for (let i = 0; i < PING_SAMPLES && Date.now() < deadline && !isAborted(signal); i++) {
    const t0 = Date.now();
    try {
      await new Promise((resolve, reject) => {
        const u = new URL(PING_URL);
        const req = https.request({
          method: 'GET',
          hostname: u.hostname,
          port: u.port || 443,
          path: u.pathname + u.search,
          agent,
          headers: { 'user-agent': USER_AGENT, accept: '*/*' }
        }, (res) => { res.resume(); resolve(); });
        req.setTimeout(3500, () => req.destroy(new Error('timeout')));
        req.on('error', reject);
        attachAbort(req, signal);
        if (signal && signal.aborted) req.destroy(new Error('aborted'));
        req.end();
      });
      samples.push(Date.now() - t0);
    } catch { /* drop failed sample */ }
  }
  if (isAborted(signal)) throw new SpeedTestError('aborted');
  if (!samples.length) throw new SpeedTestError('speedtest-ping-failed');
  return Math.min(...samples);
}

/* ---------------- shared download / upload measurement ---------------- */

// Runs parallel GET streams against `urls` until goalBytes / maxMs, computing
// throughput from the bytes that actually arrived. Used by both providers.
async function measureParallelDownload(urls, proxyPort, signal, onProgress, { goalBytes = DOWNLOAD_GOAL, maxMs = DOWNLOAD_MAX_MS } = {}) {
  const t0 = Date.now();
  const agent = makeAgent(proxyPort, signal);
  const target = goalBytes;
  let received = 0;
  let finished = false;
  let settled = false;
  const reqs = new Set();
  let lastEmit = 0;
  const emitTick = () => {
    if (typeof onProgress !== 'function') return;
    // throttle to ~10 updates/s: a raw TCP stream emits thousands of tiny
    // chunks and flooding IPC with them only burns renderer CPU
    const now = Date.now();
    if (now - lastEmit < 90) return;
    lastEmit = now;
    // floor the elapsed time so the very first tiny samples cannot spike the
    // live rate into absurd numbers (done at the main level for the same)
    const el = Math.max(0.25, (now - t0) / 1000);
    onProgress(Math.min(100, (received / target) * 100), (received * 8) / 1e6 / el);
  };
  const stop = () => {
    for (const r of reqs) { try { r.destroy(); } catch { /* noop */ } }
  };
  const maybeStop = () => {
    if (settled) return;
    if (received >= target) {
      settled = true;
      finished = true;
      stop();
    }
  };
  // hard wall-clock cap: req.setTimeout below only fires on inactivity, so a
  // slow-but-steady link could otherwise stream well past maxMs
  const hardTimer = setTimeout(() => {
    if (settled) return;
    settled = true;
    finished = true;
    stop();
  }, maxMs);
  const run = (urlStr) => new Promise((resolve) => {
    let u;
    try { u = new URL(urlStr); } catch { return resolve(); }
    const req = https.request({
      method: 'GET',
      hostname: u.hostname,
      port: u.port || 443,
      path: u.pathname + u.search,
      agent,
      headers: { 'user-agent': USER_AGENT, accept: '*/*' }
    }, (res) => {
      if (res.statusCode !== 200) { res.resume(); return resolve(); }
      res.on('data', (c) => {
        if (finished) return;
        received += c.length;
        emitTick();
        maybeStop();
      });
      res.on('end', resolve);
      res.on('error', resolve);
      res.on('close', resolve);
    });
    reqs.add(req);
    req.on('close', () => reqs.delete(req));
    req.on('error', resolve);
    req.setTimeout(maxMs, () => req.destroy());
    attachAbort(req, signal);
    req.end();
  });
  try {
    await Promise.all(urls.map((u) => run(u)));
  } finally {
    clearTimeout(hardTimer);
  }
  if (!settled) settled = true;
  if (isAborted(signal)) throw new SpeedTestError('aborted');
  const elapsed = (Date.now() - t0) / 1000;
  if (received <= 0 || elapsed <= 0) throw new SpeedTestError('speedtest-download-failed');
  return { bytes: received, mbps: round1((received * 8) / 1e6 / elapsed) };
}

// POSTs `bytes` of binary data to urlStr, counting the bytes the socket has
// accepted (backpressure aware) and accepting only a 2xx server ack.
function measureUploadUrl(urlStr, proxyPort, signal, onProgress, { bytes = UPLOAD_BYTES, maxMs = UPLOAD_MAX_MS } = {}) {
  const t0 = Date.now();
  const agent = makeAgent(proxyPort, signal);
  const target = bytes;
  const chunk = Buffer.alloc(65536, 7); // 64 KiB of non-zero bytes
  let u;
  try { u = new URL(urlStr); } catch { return Promise.resolve({ error: 'speedtest-upload-failed' }); }
  return new Promise((resolve) => {
    let writtenTotal = 0;
    let settled = false;
    let hardTimer = null;
    const report = (ok) => {
      if (settled) return;
      settled = true;
      if (hardTimer) clearTimeout(hardTimer);
      try { req.destroy(); } catch { /* noop */ }
      // 'aborted' wins even if the server happened to answer while aborting
      if (isAborted(signal)) return resolve({ error: 'aborted' });
      const el = (Date.now() - t0) / 1000;
      if (!ok) return resolve({ error: 'speedtest-upload-failed' });
      if (el <= 0 || writtenTotal <= 0) return resolve({ error: 'speedtest-upload-failed' });
      resolve({ bytes: writtenTotal, mbps: round1((writtenTotal * 8) / 1e6 / el) });
    };
    const req = https.request({
      method: 'POST',
      hostname: u.hostname,
      port: u.port || 443,
      path: u.pathname + u.search,
      agent,
      headers: {
        'user-agent': USER_AGENT,
        'content-type': 'application/octet-stream',
        'content-length': String(target)
      }
    }, (res) => {
      // accept only an explicit server acknowledgement, not the local kernel
      // flush: the old 'finish' path counted buffered bytes the server never got
      if (res.statusCode < 200 || res.statusCode >= 300) { res.resume(); return report(false); }
      res.resume();
      res.on('end', () => report(true));
      res.on('error', () => report(false));
      res.on('close', () => { if (!res.complete) report(false); });
    });
    req.on('error', () => report(false));
    req.setTimeout(maxMs, () => {
      // server not reading the body: fall back to the time-based rate over
      // whatever the socket accepted (backpressure keeps writtenTotal alive)
      report(writtenTotal > 0);
    });
    attachAbort(req, signal);
    let lastEmit = 0;
    const emitTick = () => {
      if (typeof onProgress !== 'function') return;
      const now = Date.now();
      if (now - lastEmit < 90) return;
      lastEmit = now;
      const el = Math.max(0.25, (now - t0) / 1000);
      onProgress(Math.min(100, (writtenTotal / target) * 100), (writtenTotal * 8) / 1e6 / el);
    };
    const pump = () => {
      if (settled) return;
      // one chunk per pump: backpressure keeps roughly one 64KiB slice in flight;
      // the tail write is clamped so we never exceed the advertised content-length
      const need = Math.min(chunk.length, target - writtenTotal);
      if (need <= 0) { if (!settled) req.end(); return; }
      const ok = req.write(need === chunk.length ? chunk : chunk.subarray(0, need));
      writtenTotal += need;
      emitTick();
      if (writtenTotal >= target && !settled) { req.end(); return; }
      if (!ok) return; // wait for 'drain' before writing the next chunk
      pump();
    };
    req.on('drain', pump);
    if (isAborted(signal)) { report(false); return; }
    pump();
    // hard application-level backstop so a stalled server can never hang the UI
    hardTimer = setTimeout(() => report(writtenTotal > 0), maxMs);
  });
}

/* ---------------- LibreSpeed provider ---------------- */

function parseLibreServerName(name) {
  const text = String(name || '').trim();
  let location = text;
  let sponsor = '';
  const m = text.match(/^(.*?)\s*\(([^()]*)\)\s*$/);
  if (m) {
    location = m[1].trim();
    sponsor = m[2].trim();
  }
  const idx = location.lastIndexOf(',');
  let city = location;
  let country = '';
  if (idx > 0) {
    city = location.slice(0, idx).trim();
    country = location.slice(idx + 1).trim();
  }
  return { city: city || null, country: country || null, sponsor: sponsor || null };
}

function joinLibreUrl(base, rel) {
  const b = String(base || '').replace(/\/+$/, '');
  const r = String(rel || '').replace(/^\/+/, '');
  return `${b}/${r}`;
}

function normalizeLibreServer(raw) {
  if (!raw || typeof raw !== 'object' || !raw.server) return null;
  let serverUrl = String(raw.server).trim();
  if (!serverUrl) return null;
  if (!/^https?:\/\//i.test(serverUrl)) serverUrl = 'https://' + serverUrl;
  let host = '';
  try { host = new URL(serverUrl).hostname || ''; } catch { return null; }
  const parsed = parseLibreServerName(raw.name);
  const dlURL = String(raw.dlURL || 'backend/garbage.php');
  const ulURL = String(raw.ulURL || 'backend/empty.php');
  const pingURL = String(raw.pingURL || 'backend/empty.php');
  const getIpURL = String(raw.getIpURL || 'backend/getIP.php');
  return {
    id: host,
    name: String(raw.name || host).trim(),
    server: serverUrl,
    host,
    dlURL,
    ulURL,
    pingURL,
    getIpURL,
    sponsorName: String(raw.sponsorName || parsed.sponsor || '').trim() || null,
    city: parsed.city,
    country: parsed.country
  };
}

function normalizeLibreServerList(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (const raw of list) {
    const s = normalizeLibreServer(raw);
    if (!s || seen.has(s.id)) continue;
    seen.add(s.id);
    out.push(s);
  }
  return out;
}

// Primary entries win on duplicate hosts; secondary entries fill the rest.
function mergeLibreServers(primary, secondary) {
  return normalizeLibreServerList([...(primary || []), ...(secondary || [])]);
}

function libreServerInfo(server) {
  return {
    provider: 'librespeed',
    name: server.name || '',
    host: server.host,
    ip: null,
    city: server.city || null,
    country: server.country || null,
    countryCode: null,
    isp: server.sponsorName || null
  };
}

async function loadLibreDirectory(proxyPort, signal, { directoryUrl = LIBRE_DIR_URL, timeoutMs = 3500, fetchText } = {}) {
  try {
    const getter = fetchText || ((url, opts) => httpGetText(url, opts));
    const body = await getter(directoryUrl, { proxyPort, signal, timeoutMs });
    const parsed = JSON.parse(body);
    return normalizeLibreServerList(parsed);
  } catch {
    return [];
  }
}

async function defaultProbeLibre(server, proxyPort, signal, timeoutMs) {
  try {
    const url = `${joinLibreUrl(server.server, server.pingURL)}?_=${Date.now().toString(36)}`;
    const r = await httpGetTimed(url, { proxyPort, signal, timeoutMs });
    if (r.status >= 200 && r.status < 300) return r.ms;
  } catch { /* unreachable candidate */ }
  return null;
}

// Picks the fastest reachable LibreSpeed server. Candidates are probed in
// small parallel batches so one dead host costs at most one probe timeout;
// the first batch with live servers wins (lowest latency). Dependencies are
// injectable for tests.
async function pickLibreServer(proxyPort, signal, opts = {}) {
  const {
    candidates,
    directoryUrl = LIBRE_DIR_URL,
    timeoutMs = LIBRE_PROBE_TIMEOUT_MS,
    batchSize = LIBRE_PICK_BATCH,
    maxCandidates = LIBRE_PICK_MAX_CANDIDATES,
    fetchText,
    probe
  } = opts;
  let list;
  if (Array.isArray(candidates)) {
    list = normalizeLibreServerList(candidates);
  } else {
    const dir = await loadLibreDirectory(proxyPort, signal, { directoryUrl, fetchText });
    if (isAborted(signal)) throw new SpeedTestError('aborted');
    list = mergeLibreServers(FALLBACK_SERVERS, dir);
  }
  list = list.slice(0, maxCandidates);
  const probeFn = probe || defaultProbeLibre;
  for (let i = 0; i < list.length; i += batchSize) {
    if (isAborted(signal)) throw new SpeedTestError('aborted');
    const batch = list.slice(i, i + batchSize);
    const results = await Promise.all(batch.map(async (server) => {
      let pingMs = null;
      try { pingMs = await probeFn(server, proxyPort, signal, timeoutMs); } catch { pingMs = null; }
      return { server, pingMs };
    }));
    if (isAborted(signal)) throw new SpeedTestError('aborted');
    const alive = results.filter((r) => Number.isFinite(r.pingMs) && r.pingMs >= 0);
    if (alive.length) {
      alive.sort((a, b) => a.pingMs - b.pingMs);
      return { server: alive[0].server, probeMs: alive[0].pingMs, candidates: list };
    }
  }
  return null;
}

async function measureLibrePing(server, proxyPort, signal) {
  const samples = [];
  const deadline = Date.now() + 10000;
  for (let i = 0; i < PING_SAMPLES && Date.now() < deadline && !isAborted(signal); i++) {
    try {
      const url = `${joinLibreUrl(server.server, server.pingURL)}?_=${Date.now().toString(36)}${i}`;
      const r = await httpGetTimed(url, { proxyPort, signal, timeoutMs: 3200 });
      if (r.status >= 200 && r.status < 300) samples.push(r.ms);
    } catch { /* drop failed sample */ }
  }
  if (isAborted(signal)) throw new SpeedTestError('aborted');
  if (!samples.length) throw new SpeedTestError('speedtest-ping-failed');
  return Math.min(...samples);
}

function measureLibreDownload(server, proxyPort, signal, onProgress) {
  const base = joinLibreUrl(server.server, server.dlURL);
  const urls = [0, 1, 2].map((i) => `${base}?ckSize=16&r=${Date.now().toString(36)}${i}`);
  return measureParallelDownload(urls, proxyPort, signal, onProgress, {
    goalBytes: DOWNLOAD_GOAL,
    maxMs: DOWNLOAD_MAX_MS
  }).then((r) => ({ downBytes: r.bytes, downMbps: r.mbps }));
}

function measureLibreUpload(server, proxyPort, signal, onProgress) {
  const url = joinLibreUrl(server.server, server.ulURL);
  return measureUploadUrl(url, proxyPort, signal, onProgress, {
    bytes: LIBRE_UPLOAD_BYTES,
    maxMs: UPLOAD_MAX_MS
  });
}

async function resolveLibreIp(server, proxyPort, signal) {
  try {
    const body = await httpGetText(joinLibreUrl(server.server, server.getIpURL), {
      proxyPort,
      signal,
      timeoutMs: 3000,
      headers: { accept: 'application/json' }
    });
    const j = JSON.parse(body);
    const raw = String((j && j.processedString) || '').trim();
    if (!raw) return null;
    const ip = raw.split(/\s+-\s+/)[0].trim();
    return ip || null;
  } catch {
    return null;
  }
}

/* ---------------- orchestration ---------------- */

async function runSpeedtest({ mode = 'direct', mixedPort = 2080, signal, onProgress, _pickOptions } = {}) {
  const proxyPort = mode === 'vpn' ? mixedPort : 0;
  const emit = (stage, payload) => {
    if (typeof onProgress === 'function') onProgress({ stage, ...payload });
  };
  // the server line resolves in the background: ping reports immediately and
  // the (best-effort) server metadata lands whenever it arrives
  const serverPromise = measureCloudflareServer(proxyPort, signal).catch(() => null);
  let cfServerEmitted = false;
  let cfServer = null;
  let cfPingOk = false;
  let provider = 'cloudflare';
  const emitCfServer = () => {
    if (!cfServer || !cfPingOk) return;
    if (cfServerEmitted || provider !== 'cloudflare' || isAborted(signal)) return;
    cfServerEmitted = true;
    emit('server', { server: cfServer });
  };
  serverPromise.then((server) => {
    cfServer = server;
    emitCfServer();
  });

  let pingMs = null;
  let cfError = null;
  try {
    pingMs = await measureCloudflarePing(proxyPort, signal);
    cfPingOk = true;
    emitCfServer();
  } catch (err) {
    if (err && err.code === 'aborted') throw err;
    if (isAborted(signal)) throw new SpeedTestError('aborted');
    cfError = err;
  }

  let libre = null;
  let libreInfo = null;
  if (pingMs == null) {
    // Cloudflare is unreachable over this path (some VPN exits reset its TLS
    // right after CONNECT). Pick a reachable LibreSpeed server over the same
    // transport instead; only fail if none of them answer either.
    libre = await pickLibreServer(proxyPort, signal, _pickOptions || {});
    if (isAborted(signal)) throw new SpeedTestError('aborted');
    if (!libre) throw cfError || new SpeedTestError('speedtest-ping-failed');
    provider = 'librespeed';
    libreInfo = libreServerInfo(libre.server);
    emit('server', { server: libreInfo });
    resolveLibreIp(libre.server, proxyPort, signal).then((ip) => {
      if (!ip || isAborted(signal) || !libreInfo) return;
      libreInfo = { ...libreInfo, ip };
      emit('server', { server: libreInfo });
    }).catch(() => {});
    pingMs = await measureLibrePing(libre.server, proxyPort, signal);
  }
  emit('ping', { pingMs });

  let dl;
  if (provider === 'librespeed') {
    dl = await measureLibreDownload(libre.server, proxyPort, signal, (progress, mbps) => emit('download', { progress, mbps }));
  } else {
    const r = await measureParallelDownload([DOWN_URL, DOWN_URL], proxyPort, signal, (progress, mbps) => emit('download', { progress, mbps }));
    dl = { downBytes: r.bytes, downMbps: r.mbps };
  }
  emit('download-done', { downMbps: dl.downMbps, downBytes: dl.downBytes });

  let up;
  if (provider === 'librespeed') {
    up = await measureLibreUpload(libre.server, proxyPort, signal, (progress, mbps) => emit('upload', { progress, mbps }));
  } else {
    up = await measureUploadUrl(UP_URL, proxyPort, signal, (progress, mbps) => emit('upload', { progress, mbps }), {
      bytes: UPLOAD_BYTES,
      maxMs: UPLOAD_MAX_MS
    });
  }
  if (up.error) throw new SpeedTestError(up.error);
  emit('upload-done', { upMbps: up.mbps, upBytes: up.bytes });

  let server;
  if (provider === 'librespeed') {
    server = { ...libreInfo };
  } else {
    server = cfServer || (await serverPromise) || {
      provider: 'cloudflare', host: new URL(PING_URL).hostname,
      ip: null, city: null, country: null, countryCode: null, isp: null
    };
  }
  if (isAborted(signal)) throw new SpeedTestError('aborted');
  return {
    mode,
    viaVpn: mode === 'vpn',
    provider,
    pingMs,
    downMbps: dl.downMbps,
    upMbps: up.mbps,
    downBytes: dl.downBytes,
    upBytes: up.bytes,
    server,
    finishedAt: Date.now()
  };
}

module.exports = {
  runSpeedtest,
  SpeedTestError,
  // exported for tests / tooling
  pickLibreServer,
  parseLibreServerName,
  normalizeLibreServerList,
  mergeLibreServers,
  FALLBACK_SERVERS
};

// CLI self-test:  node src/speedtest.js [direct|vpn] [mixedPort]
if (require.main === module) {
  const mode = process.argv[2] === 'vpn' ? 'vpn' : 'direct';
  const port = parseInt(process.argv[3], 10) || 2080;
  runSpeedtest({
    mode,
    mixedPort: port,
    onProgress: (p) => console.log('[progress]', JSON.stringify(p))
  })
    .then((r) => { console.log('RESULT', JSON.stringify(r)); process.exit(0); })
    .catch((e) => { console.error('FAIL', (e && e.code) || (e && e.message)); process.exit(1); });
}
