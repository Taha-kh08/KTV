'use strict';
// Resilient update feed for TahaVPN.
// Uses Node's https stack (direct connection) instead of Chromium's net stack,
// so update checks/downloads are not blocked by a broken/filtered Windows
// system proxy. All network ops retry with backoff (GitHub CDN sometimes
// resets connections mid-transfer). Pure Node module (no Electron).
const https = require('https');
const fs = require('fs');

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

function isRetryable(e) {
  const m = String((e && e.message) || e || '');
  return (
    m === 'update-timeout' ||
    m.startsWith('ECONN') || m.startsWith('EPIPE') || m.startsWith('EAI_AGAIN') ||
    m.startsWith('socket hang up') || m.startsWith('read ') || m.startsWith('write ') ||
    m.startsWith('http-5') || m === 'http-429'
  );
}

/**
 * GET a URL via Node https (direct, follows redirects, retries).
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
    const req = https.request(target, {
      method: 'GET',
      headers: { 'User-Agent': 'TahaVPN', Accept: 'application/octet-stream', ...headers },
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
    });
    req.on('timeout', () => req.destroy(new Error('update-timeout')));
    req.on('error', reject);
    req.end();
  });
}

/**
 * Stream a download to a file (direct, follows redirects, retries from scratch
 * on transient failures; caller should download to a .part path then rename).
 * @returns Promise<{ bytes:number, total:number }>
 */
async function httpsDownload(url, dest, { timeoutMs = 120000, onProgress, attempts = 4 } = {}) {
  let lastErr = null;
  for (let i = 1; i <= attempts; i++) {
    try {
      return await httpsDownloadOnce(url, dest, timeoutMs, onProgress, 0);
    } catch (e) {
      lastErr = e;
      try { fs.unlinkSync(dest); } catch { /* nothing to clean */ }
      if (i === attempts || !isRetryable(e)) break;
      await sleep(800 * i);
    }
  }
  throw lastErr;
}

function httpsDownloadOnce(url, dest, timeoutMs, onProgress, redirects) {
  return new Promise((resolve, reject) => {
    if (redirects > 5) return reject(new Error('redirect-limit'));
    let target;
    try { target = new URL(url); } catch (e) { return reject(e); }
    const req = https.request(target, {
      method: 'GET',
      headers: { 'User-Agent': 'TahaVPN', Accept: 'application/octet-stream' },
      timeout: timeoutMs // idle-socket timeout
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return resolve(httpsDownloadOnce(new URL(res.headers.location, target).toString(), dest, timeoutMs, onProgress, redirects + 1));
      }
      if (res.statusCode < 200 || res.statusCode >= 300) {
        res.resume();
        return reject(new Error(`http-${res.statusCode}`));
      }
      const ws = fs.createWriteStream(dest);
      let received = 0;
      const total = Number(res.headers['content-length']) || 0;
      res.on('data', (c) => { received += c.length; if (onProgress) onProgress(received, total); });
      res.pipe(ws);
      ws.on('finish', () => ws.close(() => resolve({ bytes: received, total })));
      ws.on('error', (e) => { res.destroy(); reject(e); });
      res.on('error', (e) => { ws.destroy(); reject(e); });
    });
    req.on('timeout', () => req.destroy(new Error('update-timeout')));
    req.on('error', (e) => reject(e));
    req.end();
  });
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
  const headers = { 'User-Agent': 'TahaVPN', Accept: 'application/vnd.github+json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const apiUrl = `https://api.github.com/repos/${owner}/${repo}/releases/latest`;
  const raw = await httpsGet(apiUrl, { timeoutMs: 12000, headers });
  const data = JSON.parse(raw.toString('utf8'));
  const tagVersion = String(data.tag_name || '').replace(/^v/, '');
  const assets = (data.assets || []).map((a) => ({ name: a.name, url: a.browser_download_url || a.url }));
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
  const setup = assets.find((a) => /^TahaVPN-Setup-.*\.exe$/.test(a.name));
  const portable = assets.find((a) => /^TahaVPN-Portable-.*\.exe$/.test(a.name));
  return {
    version,
    sha512,
    setupUrl: setup ? setup.url : '',
    portableUrl: portable ? portable.url : '',
    releaseUrl: data.html_url || `https://github.com/${owner}/${repo}/releases/latest`
  };
}

module.exports = { semverCompare, httpsGet, httpsDownload, parseLatestYml, fetchLatestRelease };
