'use strict';
// Compare http.get streaming vs undici fetch streaming against clash /traffic.
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const ROOT = 'D:\\code app taha\\vpn';
const { SingBoxCore } = require(path.join(ROOT, 'src', 'core'));
const { buildConfig } = require(path.join(ROOT, 'src', 'configgen'));
const { parseLinks } = require(path.join(ROOT, 'src', 'parse'));
const SINGBOX = path.join(ROOT, 'bin', 'sing-box.exe');

async function withCore(fn) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tahavpn-traffic-'));
  const core = new SingBoxCore(SINGBOX, tmp);
  const link = 'ss://' + Buffer.from('aes-256-gcm:smoketest', 'utf8').toString('base64url') + '@127.0.0.1:8388#SmokeTest';
  const profile = parseLinks(link).profiles[0];
  const config = buildConfig(profile, { mixedPort: 2081, clashPort: 9094, cachePath: path.join(tmp, 'cache.db') });
  await core.start(config);
  try { return await fn(core); } finally { await core.stop(); fs.rmSync(tmp, { recursive: true, force: true }); }
}

function httpGetProbe(port, ms) {
  return new Promise((resolve) => {
    let lines = 0, first = null;
    const t0 = Date.now();
    const req = http.get({ host: '127.0.0.1', port, path: '/traffic' }, (res) => {
      console.log('[http.get] status', res.statusCode, 'headers', JSON.stringify(res.headers));
      res.setEncoding('utf8');
      let buf = '';
      res.on('data', (c) => {
        buf += c; let i;
        while ((i = buf.indexOf('\n')) >= 0) { buf = buf.slice(i + 1); lines++; if (!first) { first = Date.now() - t0; console.log('[http.get] first line after', first, 'ms'); } }
      });
      res.on('end', () => console.log('[http.get] ended'));
    });
    req.on('error', (e) => console.log('[http.get] error', e.message));
    setTimeout(() => { req.destroy(); console.log('[http.get] lines:', lines); resolve(lines); }, ms);
  });
}

async function fetchProbe(port, ms) {
  let lines = 0, first = null;
  const t0 = Date.now();
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), ms);
  try {
    const res = await fetch(`http://127.0.0.1:${port}/traffic`, { signal: ac.signal });
    console.log('[fetch] status', res.status, 'headers', JSON.stringify(Object.fromEntries(res.headers.entries())));
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf('\n')) >= 0) { buf = buf.slice(i + 1); lines++; if (!first) { first = Date.now() - t0; console.log('[fetch] first line after', first, 'ms'); } }
    }
  } catch (e) {
    console.log('[fetch] error:', e.name, e.message, e.cause && e.cause.message);
  }
  clearTimeout(timer);
  console.log('[fetch] lines:', lines);
  return lines;
}

async function main() {
  const httpLines = await withCore((core) => httpGetProbe(core.clashPort, 4000));
  const fetchLines = await withCore((core) => fetchProbe(core.clashPort, 4000));
  console.log(`SUMMARY http.get=${httpLines} fetch=${fetchLines}`);
  process.exit(httpLines > 0 ? 0 : 1);
}
main().catch((e) => { console.error('probe failed:', e); process.exit(2); });
