'use strict';

// node tests/traffic-e2e.js — isolated real app, IPC, sing-box and local traffic.
// Never changes the user's store, system proxy, or TUN configuration.
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const root = path.join(__dirname, '..');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const children = [];
const chunk = Buffer.alloc(65536, 0x61);
const chunks = 96;
const expectedBytes = chunk.length * chunks;
const tempRoot = process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Temp', 'opencode') : os.tmpdir();
fs.mkdirSync(tempRoot, { recursive: true });
const work = fs.mkdtempSync(path.join(tempRoot, 'ktg-traffic-'));
let pageUrl;
let uploaded = 0;

async function freePort() {
  const server = net.createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

async function evaluate(expression) {
  const ws = new WebSocket(pageUrl);
  try {
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(() => { ws.close(); reject(new Error('CDP timed out')); }, 15000);
      ws.onerror = error => { clearTimeout(timer); reject(new Error('CDP socket failed', { cause: error })); };
      ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate',
        params: { expression, awaitPromise: true, returnByValue: true } }));
      ws.onmessage = event => {
        const message = JSON.parse(event.data);
        if (message.id !== 1) return;
        clearTimeout(timer);
        if (message.error || message.result.exceptionDetails) reject(new Error(JSON.stringify(message)));
        else resolve(message.result.result.value);
      };
    });
  } finally { ws.close(); }
}

const target = http.createServer((req, res) => {
  if (req.method === 'POST') {
    req.on('data', data => { uploaded += data.length; });
    req.on('end', () => { res.writeHead(204); res.end(); });
    return;
  }
  res.writeHead(200, { 'content-length': expectedBytes });
  let count = 0;
  const timer = setInterval(() => {
    res.write(chunk);
    count += 1;
    if (count === chunks) { clearInterval(timer); res.end(); }
  }, 40);
  res.on('close', () => clearInterval(timer));
});

function transfer(mixedPort, targetPort, upload = false) {
  return new Promise((resolve, reject) => {
    let timer;
    const req = http.request({ host: '127.0.0.1', port: mixedPort,
      path: `http://127.0.0.1:${targetPort}/${upload ? 'upload' : 'download'}`,
      method: upload ? 'POST' : 'GET', headers: upload ? { 'content-length': expectedBytes } : {} }, res => {
      assert.equal(res.statusCode, upload ? 204 : 200);
      let received = 0;
      res.on('data', data => { received += data.length; });
      res.on('end', () => resolve(received));
      res.on('error', reject);
    });
    req.setTimeout(10000, () => req.destroy(new Error('transfer timeout')));
    req.on('error', reject);
    req.on('close', () => clearInterval(timer));
    if (!upload) { req.end(); return; }
    let count = 0;
    timer = setInterval(() => {
      req.write(chunk);
      count += 1;
      if (count === chunks) { clearInterval(timer); req.end(); }
    }, 40);
  });
}

async function main() {
  await new Promise(resolve => target.listen(0, '127.0.0.1', resolve));
  const targetPort = target.address().port;
  const ssPort = await freePort();
  const mixedPort = await freePort();
  const clashPort = await freePort();
  const debugPort = await freePort();
  const userData = path.join(work, 'userdata');
  fs.mkdirSync(userData);
  const password = 'local-traffic-test-only';
  const serverConfig = path.join(work, 'server.json');
  fs.writeFileSync(serverConfig, JSON.stringify({ log: { level: 'warn' },
    inbounds: [{ type: 'shadowsocks', listen: '127.0.0.1', listen_port: ssPort, method: 'aes-256-gcm', password }],
    outbounds: [{ type: 'direct' }] }));
  const ss = spawn(path.join(root, 'bin', 'sing-box.exe'), ['run', '-c', serverConfig],
    { windowsHide: true, stdio: 'ignore' });
  children.push(ss);
  const profile = { id: 'local-traffic', type: 'shadowsocks', name: 'Local traffic verification',
    server: '127.0.0.1', server_port: ssPort, method: 'aes-256-gcm', password };
  fs.writeFileSync(path.join(userData, 'store.json'), JSON.stringify({ profiles: [profile], selectedId: profile.id,
    subscriptions: [], pins: {}, warp: {}, settings: { lang: 'en', theme: 'blue', mixedPort, clashPort,
      autoProxy: false, tun: false, tunEngine: 'singbox', animations: false, closeToTray: false,
      appVpn: { enabled: false, apps: [] } } }));
  const electron = spawn(require('electron'), [root, `--tahavpn-userdata=${userData}`, `--remote-debugging-port=${debugPort}`],
    { cwd: root, windowsHide: true, stdio: 'ignore' });
  children.push(electron);
  for (let attempt = 0; attempt < 60 && !pageUrl; attempt++) {
    try {
      const response = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
      const pages = await response.json();
      pageUrl = pages.find(page => page.type === 'page' && /index\.html/.test(page.url))?.webSocketDebuggerUrl;
    } catch { /* isolated app still starting */ }
    if (!pageUrl) await pause(250);
  }
  assert.ok(pageUrl, 'real renderer started');
  await evaluate(`(async () => {
    while (!document.querySelector('#traffic-state')?.textContent) await new Promise(resolve => setTimeout(resolve, 50));
    window.__readings = [];
    window.__statuses = [];
    window.__usages = [];
    window.__initialUsage = (await window.vpn.getState()).sessionUsage;
    window.vpn.onStatus(sample => window.__statuses.push(sample));
    window.vpn.onUsage(sample => window.__usages.push(sample));
    window.vpn.onTraffic(sample => window.__readings.push({ ...sample,
      upText: document.querySelector('#stat-up').textContent,
      downText: document.querySelector('#stat-down').textContent,
      usageUp: document.querySelector('#session-up')?.textContent,
      usageDown: document.querySelector('#session-down')?.textContent,
      feed: document.querySelector('#stats').dataset.feed }));
    await window.vpn.connect();
    return true;
  })()`);
  assert.equal(await evaluate(`window.vpn.getState().then(state => state.trafficSupported)`), true);
  assert.equal(await evaluate('window.__initialUsage'), null, 'usage is unknown before the first connection');
  assert.deepEqual(await evaluate(`window.vpn.getState().then(state => state.sessionUsage)`), { up: 0, down: 0 },
    'Connect resets main-process session counters before transfer');
  assert.equal(await transfer(mixedPort, targetPort), expectedBytes);
  await transfer(mixedPort, targetPort, true);
  assert.equal(uploaded, expectedBytes, 'server received the entire upload');
  await evaluate(`(async () => {
    const deadline = performance.now() + 5000;
    while (!window.__readings.some(sample => sample.up === 0 && sample.down === 0 && sample.feed === 'idle'
      && sample.sessionUsage?.up >= ${expectedBytes} && sample.sessionUsage?.down >= ${expectedBytes})
      && performance.now() < deadline) await new Promise(resolve => setTimeout(resolve, 200));
    return true;
  })()`);
  const readings = await evaluate('window.__readings');
  process.stdout.write(JSON.stringify({ recentReadings: readings.slice(-4) }) + '\n');
  assert.ok(readings.some(sample => sample.down > 500000 && /MB\/s|KB\/s/.test(sample.downText) && sample.feed === 'live'),
    'real download rate is visible through IPC');
  assert.ok(readings.some(sample => sample.up > 500000 && /MB\/s|KB\/s/.test(sample.upText) && sample.feed === 'live'),
    'real upload rate is visible through IPC');
  assert.ok(readings.some(sample => sample.up === 0 && sample.down === 0 && sample.feed === 'idle'),
    'real idle sample is distinct from a missing stream');
  assert.ok(readings.every(sample => sample.sessionUsage && Number.isFinite(sample.sessionUsage.up)
    && Number.isFinite(sample.sessionUsage.down) && sample.sessionUsage.up >= 0 && sample.sessionUsage.down >= 0),
  'every traffic IPC sample includes finite nonnegative main-process totals');
  assert.ok(readings.every((sample, index) => index === 0
    || (sample.sessionUsage.up >= readings[index - 1].sessionUsage.up
      && sample.sessionUsage.down >= readings[index - 1].sessionUsage.down)),
  'usage never decreases within the connection');
  const finalUsage = await evaluate(`(async () => {
    const deadline = performance.now() + 5000;
    let snapshot;
    do {
      snapshot = (await window.vpn.getState()).sessionUsage;
      if (snapshot?.up >= ${expectedBytes} && snapshot?.down >= ${expectedBytes}) return snapshot;
      await new Promise(resolve => setTimeout(resolve, 100));
    } while (performance.now() < deadline);
    return snapshot;
  })()`);
  assert.ok(finalUsage?.up >= expectedBytes && finalUsage?.down >= expectedBytes,
    'authoritative aggregate totals include all upload and download bytes, including completed connections');
  const usageEvents = await evaluate('window.__usages');
  assert.ok(usageEvents.every(sample => Number.isFinite(sample.up) && Number.isFinite(sample.down)
    && sample.up >= 0 && sample.down >= 0), 'authoritative usage IPC contains finite nonnegative counters');
  assert.ok(usageEvents.some(sample => sample.up >= expectedBytes && sample.down >= expectedBytes),
    'authoritative usage events include both complete transfers');
  assert.ok(readings.some(sample => /MB|GB/.test(sample.usageUp || '') && /MB|GB/.test(sample.usageDown || '')),
    'renderer displays real cumulative upload and download totals beneath rates');
  process.stdout.write(JSON.stringify({ downloaded: expectedBytes, uploaded,
    peakUpload: Math.max(...readings.map(sample => sample.up)),
    peakDownload: Math.max(...readings.map(sample => sample.down)), samples: readings.length }) + '\n');
  // A renderer reload discards its local state but must preserve main-process totals.
  await evaluate('setTimeout(() => location.reload(), 0); true');
  await pause(500);
  const restored = await evaluate(`(async () => {
    const deadline = performance.now() + 5000;
    while (!document.querySelector('#session-up')?.textContent.includes('MB') && performance.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    return { usage: (await window.vpn.getState()).sessionUsage,
      up: document.querySelector('#session-up')?.textContent,
      down: document.querySelector('#session-down')?.textContent };
  })()`);
  assert.ok(restored.usage?.up >= finalUsage.up && restored.usage?.down >= finalUsage.down,
    'main-process totals survive renderer reload');
  assert.match(restored.up || '', /MB|GB/, 'upload usage hydrates after renderer reload');
  assert.match(restored.down || '', /MB|GB/, 'download usage hydrates after renderer reload');
  await evaluate(`window.__statuses = []; window.vpn.onStatus(sample => window.__statuses.push(sample)); window.vpn.disconnect()`);
  await pause(1200);
  const disconnectedUsage = await evaluate('window.vpn.getState().then(state => state.sessionUsage)');
  assert.ok(disconnectedUsage?.up >= finalUsage.up && disconnectedUsage?.down >= finalUsage.down,
    'disconnect preserves the final session totals in publicState');
  const disconnectStatus = await evaluate(`window.__statuses.find(sample => sample.status === 'disconnected')`);
  assert.deepEqual(disconnectStatus?.sessionUsage, disconnectedUsage,
    'disconnected status IPC carries the same preserved session totals');
  assert.deepEqual(await evaluate(`({ feed: document.querySelector('#stats').dataset.feed,
    up: document.querySelector('#stat-up').textContent, down: document.querySelector('#stat-down').textContent })`),
  { feed: 'disconnected', up: '—', down: '—' });
  await evaluate(`window.__readings = []; window.vpn.onTraffic(sample => window.__readings.push({ ...sample,
    feed: document.querySelector('#stats').dataset.feed })); window.vpn.connect()`);
  assert.deepEqual(await evaluate('window.vpn.getState().then(state => state.sessionUsage)'), { up: 0, down: 0 },
    'new Connect resets session totals after a completed session');
  const connectingStatus = await evaluate(`window.__statuses.find(sample => sample.status === 'connecting')`);
  assert.deepEqual(connectingStatus?.sessionUsage, { up: 0, down: 0 },
    'connecting status IPC immediately communicates the reset');
  assert.equal(await transfer(mixedPort, targetPort), expectedBytes);
  const reconnected = await evaluate('window.__readings');
  assert.ok(reconnected.some(sample => sample.down > 500000 && sample.feed === 'live'), 'fresh traffic after reconnect');
  await evaluate('window.vpn.disconnect()');
  process.stdout.write('PASS real upload, download, idle, reset and reconnect\n');
}

main().catch(error => { process.stderr.write(error.stack + '\n'); process.exitCode = 1; }).finally(async () => {
  if (pageUrl) {
    try { await evaluate('window.vpn.disconnect()'); await evaluate('window.close()'); } catch { /* app closed */ }
  }
  target.closeAllConnections();
  target.close();
  for (const child of children) {
    if (child.exitCode !== null) continue;
    if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    else child.kill();
  }
});
