'use strict';
// Probe: Cloudflare Warp registration through Electron net.fetch (the path
// main.js uses) — verifies the in-app registration transport.
const { app, net } = require('electron');
const fs = require('fs');
const log = (s) => { try { fs.appendFileSync('D:\\code app taha\\vpn\\tests\\probe-warp-electron.log', s + '\n'); } catch {} };
try { fs.rmSync('D:\\code app taha\\vpn\\tests\\probe-warp-electron.log', { force: true }); } catch {}

app.whenReady().then(async () => {
  const { registerWarp } = require('D:\\code app taha\\vpn\\src\\warp');
  const transport = async (method, url, headers, body) => {
    try {
      const res = await net.fetch(url, { method, headers, body: body || undefined, signal: AbortSignal.timeout(20000) });
      const text = await res.text();
      log(`transport: ${method} ${url.slice(0, 60)} -> ${res.status} len=${text.length}`);
      return { status: res.status, text };
    } catch (e) {
      log(`transport THREW: ${e.name}: ${e.message} | cause: ${e.cause && (e.cause.code || e.cause.message)} | stack1: ${(e.stack || '').split('\n')[1] || ''}`);
      throw e;
    }
  };
  try {
    const w = await registerWarp({ transport });
    log('NET.FETCH REGISTRATION OK: ' + JSON.stringify({ v4: w.addressV4, ep: `${w.endpointHost}:${w.endpointPort}` }));
  } catch (e) {
    log('REGISTRATION FAILED: code=' + (e.code || '-') + ' msg=' + (e.message || e));
  }
  app.exit(0);
}).catch((e) => { log('probe crash: ' + e.message); app.exit(1); });
