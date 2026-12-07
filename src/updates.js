'use strict';
// Resilient update feed for TahaVPN.
// Uses Node's https stack (direct connection) instead of Chromium's net stack,
// so update checks/downloads are not blocked by a broken/filtered Windows
// system proxy. Pure Node module (no Electron), so it is unit-testable.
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

/**
 * GET a URL via Node https (direct, follows redirects).
 * @returns Promise<Buffer>
 */
function httpsGet(url, { timeoutMs = 15000, redirects = 0, headers = {} } = {}) {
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
        return resolve(httpsGet(new URL(res.headers.location, target).toString(), { timeoutMs, redirects: redirects + 1, headers }));
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) resolve(Buffer.concat(chunks));
        else reject(new Error(`http-${res.statusCode}`));
      });
    });
    req.on('timeout', () => req.destroy(new Error('update-timeout')));
    req.on('error', reject);
    req.end();
  });
}

/**
 * Stream a download to a file (direct, follows redirects).
 * @returns Promise<{ bytes:number, total:number }>
 */
function httpsDownload(url, dest, { timeoutMs = 1800000, onProgress } = {}) {
  return new Promise((resolve, reject) => {
    const doGet = (u, redirects) => {
      if (redirects > 5) return reject(new Error('redirect-limit'));
      let target;
      try { target = new URL(u); } catch (e) { return reject(e); }
      const req = https.request(target, {
        method: 'GET',
        headers: { 'User-Agent': 'TahaVPN', Accept: 'application/octet-stream' },
        timeout: timeoutMs
      }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          return doGet(new URL(res.headers.location, target).toString(), redirects + 1);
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
        res.on('error', reject);
      });
      req.on('timeout', () => req.destroy(new Error('update-timeout')));
      req.on('error', reject);
      req.end();
    };
    doGet(url, 0);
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
