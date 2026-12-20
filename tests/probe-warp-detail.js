'use strict';
// Detailed diagnosis of net.fetch against the Cloudflare registration API.
const { app, net } = require('electron');
const fs = require('fs');
const log = (s) => { try { fs.appendFileSync('D:\\code app taha\\vpn\\tests\\probe-warp-detail.log', s + '\n'); } catch {} };
try { fs.rmSync('D:\\code app taha\\vpn\\tests\\probe-warp-detail.log', { force: true }); } catch {}

app.whenReady().then(async () => {
  const url = 'https://api.cloudflareclient.com/v0a2158/reg';
  const body = JSON.stringify({ key: 'dGVzdA==', install_id: '', fcm_token: '', tos: new Date().toISOString(), model: 'PC', serial_number: 'x', locale: 'en_US' });

  // 1) full error detail with okhttp UA
  try {
    const res = await net.fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'okhttp/3.12.1', Accept: 'application/json' },
      body,
      signal: AbortSignal.timeout(20000)
    });
    log(`okhttp-UA: status=${res.status} body=${(await res.text()).slice(0, 120)}`);
  } catch (e) {
    log(`okhttp-UA: THREW ${e.name}: ${e.message} | cause: ${e.cause && (e.cause.code || e.cause.message)}`);
  }

  // 2) default UA (no override)
  try {
    const res = await net.fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: AbortSignal.timeout(20000) });
    log(`default-UA: status=${res.status} body=${(await res.text()).slice(0, 120)}`);
  } catch (e) {
    log(`default-UA: THREW ${e.name}: ${e.message} | cause: ${e.cause && (e.cause.code || e.cause.message)}`);
  }

  // 3) GET on the API root (no body) to see if plain GET works
  try {
    const res = await net.fetch('https://api.cloudflareclient.com/', { signal: AbortSignal.timeout(20000) });
    log(`plain GET: status=${res.status}`);
  } catch (e) {
    log(`plain GET: THREW ${e.name}: ${e.message} | cause: ${e.cause && (e.cause.code || e.cause.message)}`);
  }

  // 4) GET to a neutral host through net.fetch (baseline)
  try {
    const res = await net.fetch('https://www.cloudflare.com/cdn-cgi/trace', { signal: AbortSignal.timeout(20000) });
    log(`baseline cloudflare.com: status=${res.status}`);
  } catch (e) {
    log(`baseline: THREW ${e.name}: ${e.message} | cause: ${e.cause && (e.cause.code || e.cause.message)}`);
  }

  app.exit(0);
}).catch((e) => { log('crash: ' + e.message); app.exit(1); });
